import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { auditHis } from "@/lib/his/audit";
import { requireIcuClinical } from "@/lib/icu/access";
import { evaluateAdmissionAlerts } from "@/lib/icu/evaluate";
import { OBSERVATION_KINDS } from "@/lib/icu/rules";

const schema = z.object({ kind: z.enum(OBSERVATION_KINDS), values: z.record(z.string().max(40), z.union([z.number(), z.string().max(500), z.boolean(), z.null()])).default({}), note: z.string().trim().max(2000).nullish(), recordedAt: z.coerce.date().optional() });

export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireIcuClinical(user, req);
  const id = parseId((await params).id);
  const q = new URL(req.url).searchParams;
  if (!await prisma.icuAdmission.findFirst({ where: { id, facilityId: access.facility.id }, select: { id: true } })) throw notFound("ICU admission not found");
  const observations = await prisma.icuObservation.findMany({ where: { icuAdmissionId: id, facilityId: access.facility.id, ...(q.get("kind") ? { kind: q.get("kind")! } : {}) }, orderBy: { recordedAt: "desc" }, take: Math.min(500, Number(q.get("limit")) || 100) });
  return NextResponse.json({ observations });
});

// POST — record a bedside entry (vitals, fluids, ventilator, …). Entries are append-only; a correction is a new entry. Approved rules re-evaluate.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireIcuClinical(user, req);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const admission = await prisma.icuAdmission.findFirst({ where: { id, facilityId: access.facility.id }, select: { id: true, status: true } });
  if (!admission) throw notFound("ICU admission not found");
  if (!["ACTIVE", "STEP_DOWN_PLANNED"].includes(admission.status)) throw conflict("This ICU admission has ended");
  const recordedAt = body.recordedAt ?? new Date();
  if (recordedAt.getTime() > Date.now() + 5 * 60_000) throw conflict("An entry cannot be dated in the future");
  const row = await prisma.icuObservation.create({ data: { facilityId: access.facility.id, icuAdmissionId: id, kind: body.kind, recordedAt, recordedById: user.id, values: body.values as never, note: body.note ?? null } });
  const alerts = await evaluateAdmissionAlerts(access.facility.id, id);
  await auditHis(access, "ICU_OBSERVATION_RECORDED", "IcuObservation", row.id, req, { details: { kind: body.kind, alerts: alerts.length } });
  return NextResponse.json({ observation: row, alertsRaised: alerts.map((a) => ({ id: a.id, severity: a.severity, title: a.title })) }, { status: 201 });
});
