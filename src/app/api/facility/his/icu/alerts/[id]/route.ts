import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { auditHis } from "@/lib/his/audit";
import { requireIcuClinical } from "@/lib/icu/access";
import { canMoveAlert, snoozeProblem, type AlertStatus } from "@/lib/icu/rules";

const schema = z.object({ status: z.enum(["ACKNOWLEDGED", "SNOOZED", "ESCALATED", "RESOLVED", "FALSE_POSITIVE"]), snoozeMinutes: z.number().int().min(1).max(240).optional(), resolution: z.string().trim().min(3).max(300).optional() });

// PATCH — acknowledge, snooze (where the rule allows), escalate, resolve, or mark a false positive. Every action is attributed.
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireIcuClinical(user, req);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const alert = await prisma.icuAlert.findFirst({ where: { id, facilityId: access.facility.id }, include: { rule: { select: { snoozeMinutes: true } } } });
  if (!alert) throw notFound("Alert not found");
  if (!canMoveAlert(alert.status as AlertStatus, body.status)) throw conflict(`A ${alert.status.toLowerCase()} alert cannot become ${body.status.toLowerCase()}`);
  if (["RESOLVED", "FALSE_POSITIVE"].includes(body.status) && !body.resolution) throw badRequest("Record how this was resolved");
  let snoozedUntil: Date | null = null;
  if (body.status === "SNOOZED") {
    if (!body.snoozeMinutes) throw badRequest("Choose a snooze duration");
    const problem = snoozeProblem(alert.rule, alert.severity, body.snoozeMinutes);
    if (problem) throw conflict(problem);
    snoozedUntil = new Date(Date.now() + body.snoozeMinutes * 60_000);
  }
  const { count } = await prisma.icuAlert.updateMany({ where: { id, status: alert.status }, data: { status: body.status, snoozedUntil, ackById: user.id, ackAt: new Date(), ...(body.resolution ? { resolution: body.resolution } : {}) } });
  if (!count) throw conflict("This alert was just updated by someone else");
  await auditHis(access, "ICU_ALERT_UPDATED", "IcuAlert", id, req, { details: { from: alert.status, to: body.status, severity: alert.severity } });
  return NextResponse.json({ ok: true });
});
