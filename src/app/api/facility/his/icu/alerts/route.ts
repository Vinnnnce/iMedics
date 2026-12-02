import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { requireIcuClinical } from "@/lib/icu/access";
import { escalationDue, snoozeExpired } from "@/lib/icu/rules";

// GET /api/facility/his/icu/alerts?unitId= — the live alert queue, critical first. Opening it also wakes expired snoozes and
// escalates alerts that nobody acknowledged within their rule's time, so the queue is correct without a background job.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireIcuClinical(user, req);
  const now = new Date();
  const unitId = new URL(req.url).searchParams.get("unitId");
  const rows = await prisma.icuAlert.findMany({
    where: { facilityId: access.facility.id, status: { in: ["OPEN", "ACKNOWLEDGED", "SNOOZED", "ESCALATED"] }, ...(unitId ? { icuAdmission: { unitId } } : {}) },
    include: { rule: { select: { escalateAfterMinutes: true, routeRole: true } }, icuAdmission: { select: { id: true, unit: { select: { id: true, name: true } }, admission: { select: { patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true } } } } } } },
    take: 300,
  });
  const wake = rows.filter((a) => snoozeExpired(a, now)).map((a) => a.id);
  const escalate = rows.filter((a) => escalationDue(a, a.rule, now)).map((a) => a.id);
  if (wake.length) await prisma.icuAlert.updateMany({ where: { id: { in: wake }, status: "SNOOZED" }, data: { status: "OPEN", snoozedUntil: null } });
  if (escalate.length) await prisma.icuAlert.updateMany({ where: { id: { in: escalate }, status: "OPEN" }, data: { status: "ESCALATED" } });
  const rank = { CRITICAL: 0, WARNING: 1, INFO: 2 } as Record<string, number>;
  const alerts = rows.map((a) => ({ ...a, status: escalate.includes(a.id) ? "ESCALATED" : wake.includes(a.id) ? "OPEN" : a.status })).sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9) || a.createdAt.getTime() - b.createdAt.getTime());
  return NextResponse.json({ alerts, counts: { critical: alerts.filter((a) => a.severity === "CRITICAL").length, warning: alerts.filter((a) => a.severity === "WARNING").length, info: alerts.filter((a) => a.severity === "INFO").length } });
});
