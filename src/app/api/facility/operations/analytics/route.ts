import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseQuery } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";

const querySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const round = (n: number) => Math.round(n * 10) / 10;

// GET /api/facility/operations/analytics — real figures from the operation register.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "VIEW_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const q = parseQuery(req, querySchema);
  const to = q.to ?? new Date();
  const from = q.from ?? new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
  const departmentFilter = access.departmentIds === null
    ? {}
    : { departmentId: { in: access.departmentIds } };

  const [operations, theatres, departments] = await Promise.all([
    prisma.operation.findMany({
      where: { facilityId: access.facility.id, scheduledStart: { gte: from, lte: to }, ...departmentFilter },
      select: {
        id: true, status: true, urgency: true, departmentId: true, theatreId: true,
        expectedMinutes: true, actualStart: true, actualEnd: true,
        estimatedBloodLossMl: true, actualBloodLossMl: true, complications: true,
        team: { select: { role: true, staff: { select: { id: true, fullName: true } } } },
      },
    }),
    prisma.operationTheatre.findMany({ where: { facilityId: access.facility.id, active: true, ...departmentFilter }, select: { id: true, name: true } }),
    prisma.facilityDepartment.findMany({
      where: { facilityId: access.facility.id, ...(access.departmentIds !== null ? { id: { in: access.departmentIds } } : {}) },
      select: { id: true, name: true },
    }),
  ]);

  const deptName = new Map(departments.map((d) => [d.id, d.name]));
  const theatreName = new Map(theatres.map((t) => [t.id, t.name]));
  const byStatus: Record<string, number> = {};
  const byDepartment: Record<string, number> = {};
  const byTheatre: Record<string, number> = {};
  const bySurgeon: Record<string, number> = {};
  let durationSum = 0;
  let durationCount = 0;
  let estimatedLoss = 0;
  let actualLoss = 0;
  let complications = 0;

  for (const op of operations) {
    byStatus[op.status] = (byStatus[op.status] ?? 0) + 1;
    const dept = op.departmentId ? deptName.get(op.departmentId) ?? "Unassigned" : "Unassigned";
    byDepartment[dept] = (byDepartment[dept] ?? 0) + 1;
    const room = op.theatreId ? theatreName.get(op.theatreId) ?? "Unassigned" : "Unassigned";
    byTheatre[room] = (byTheatre[room] ?? 0) + 1;
    for (const member of op.team) {
      if (member.role !== "LEAD_SURGEON") continue;
      bySurgeon[member.staff.fullName] = (bySurgeon[member.staff.fullName] ?? 0) + 1;
    }
    if (op.actualStart && op.actualEnd) {
      durationSum += (op.actualEnd.getTime() - op.actualStart.getTime()) / 60_000;
      durationCount += 1;
    }
    estimatedLoss += op.estimatedBloodLossMl ?? 0;
    actualLoss += op.actualBloodLossMl ?? 0;
    if (op.complications?.trim()) complications += 1;
  }

  const completed = operations.filter((o) => o.status === "COMPLETED").length;
  const periodMinutes = ((to.getTime() - from.getTime()) / 60_000) * Math.max(theatres.length, 1);
  const usedMinutes = operations.reduce((sum, o) => sum + (o.actualStart && o.actualEnd ? (o.actualEnd.getTime() - o.actualStart.getTime()) / 60_000 : o.expectedMinutes), 0);
  const theatreUtilisationPct = periodMinutes > 0 ? round((usedMinutes / periodMinutes) * 100) : 0;

  return NextResponse.json({
    period: { from, to },
    totals: {
      operations: operations.length,
      elective: operations.filter((o) => o.urgency === "ELECTIVE").length,
      emergency: operations.filter((o) => o.urgency === "EMERGENCY").length,
      completed,
      cancelled: operations.filter((o) => o.status === "CANCELLED").length,
      postponed: operations.filter((o) => o.status === "POSTPONED").length,
      complications,
      averageDurationMinutes: durationCount ? round(durationSum / durationCount) : 0,
      theatreUtilisationPct,
      estimatedBloodLossMl: estimatedLoss,
      actualBloodLossMl: actualLoss,
    },
    byStatus,
    byDepartment,
    byTheatre,
    bySurgeon,
    theatres: theatres.length,
  });
});
