import { prisma } from "@/lib/prisma";

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const round = (n: number) => Math.round(n * 10) / 10;

/** Census dashboard metrics, computed from admission, bed and encounter records. */
export async function censusSummary(facilityId: string, range: { from?: Date; to?: Date } = {}) {
  const to = range.to ?? new Date();
  const from = range.from ?? startOfDay(to);
  const todayStart = startOfDay(new Date());
  const tomorrow = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

  const [
    active, newToday, dischargedToday, cancelledToday, transfersToday,
    beds, wards, dischargesInPeriod, admissionsInPeriod, awaitingDischarge, encounters,
  ] = await Promise.all([
    prisma.admission.count({ where: { facilityId, status: "ACTIVE" } }),
    prisma.admission.count({ where: { facilityId, admissionDate: { gte: todayStart, lt: tomorrow } } }),
    prisma.admission.count({ where: { facilityId, dischargeDate: { gte: todayStart, lt: tomorrow } } }),
    prisma.admission.count({ where: { facilityId, status: "CANCELLED", updatedAt: { gte: todayStart, lt: tomorrow } } }),
    prisma.wardTransfer.count({ where: { admission: { facilityId }, transferredAt: { gte: todayStart, lt: tomorrow } } }),
    prisma.bed.findMany({ where: { facilityId }, select: { status: true, ward: { select: { departmentId: true, department: { select: { name: true } } } } } }),
    prisma.ward.findMany({ where: { facilityId, status: "ACTIVE" }, select: { id: true, name: true } }),
    prisma.admission.findMany({
      where: { facilityId, dischargeDate: { gte: from, lte: to }, status: { in: ["DISCHARGED", "TRANSFERRED"] } },
      select: { admissionDate: true, dischargeDate: true },
    }),
    prisma.admission.findMany({
      where: { facilityId, admissionDate: { gte: from, lte: to } },
      select: { status: true, encounter: { select: { type: true } }, currentWard: { select: { department: { select: { name: true } } } } },
    }),
    prisma.encounter.count({ where: { facilityId, status: "AWAITING_DISCHARGE" } }),
    prisma.encounter.findMany({
      where: { facilityId, status: { notIn: ["DISCHARGED", "TRANSFERRED"] }, admissionId: { not: null } },
      select: { type: true },
    }),
  ]);

  const occupied = beds.filter((b) => b.status === "OCCUPIED").length;
  const available = beds.filter((b) => b.status === "AVAILABLE").length;
  const byDepartment: Record<string, number> = {};
  for (const admission of admissionsInPeriod) {
    const name = admission.currentWard?.department?.name ?? "Unassigned";
    byDepartment[name] = (byDepartment[name] ?? 0) + 1;
  }
  const byWard: Record<string, number> = {};
  for (const ward of wards) byWard[ward.name] = 0;
  const activeByWard = await prisma.admission.groupBy({
    by: ["currentWardId"],
    where: { facilityId, status: "ACTIVE", currentWardId: { not: null } },
    _count: { _all: true },
  });
  const wardNames = await prisma.ward.findMany({ where: { facilityId }, select: { id: true, name: true } });
  const nameById = new Map(wardNames.map((w) => [w.id, w.name]));
  for (const row of activeByWard) {
    if (!row.currentWardId) continue;
    byWard[nameById.get(row.currentWardId) ?? "Unassigned"] = row._count._all;
  }

  const losDays = dischargesInPeriod
    .filter((a) => a.dischargeDate)
    .map((a) => (a.dischargeDate!.getTime() - a.admissionDate.getTime()) / 86_400_000);
  const averageLengthOfStay = losDays.length ? round(losDays.reduce((s, n) => s + n, 0) / losDays.length) : 0;
  const emergency = encounters.filter((e) => e.type.includes("EMERGENCY")).length;
  const planned = encounters.length - emergency;

  return {
    period: { from, to },
    totals: {
      admitted: active,
      newAdmissionsToday: newToday,
      dischargesToday: dischargedToday,
      transfersToday,
      cancelledToday,
      awaitingDischarge,
      emergencyAdmissions: emergency,
      plannedAdmissions: planned,
      occupiedBeds: occupied,
      availableBeds: available,
      totalBeds: beds.length,
      occupancyPct: beds.length ? round((occupied / beds.length) * 100) : 0,
      averageLengthOfStay,
      wards: wards.length,
    },
    byDepartment,
    byWard,
  };
}

export type CensusSummary = Awaited<ReturnType<typeof censusSummary>>;
