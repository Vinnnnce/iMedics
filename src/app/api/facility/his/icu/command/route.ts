import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { requireIcuClinical } from "@/lib/icu/access";

// GET /api/facility/his/icu/command — central ICU overview: every unit's census and beds, open alerts by severity, equipment and on-duty cover.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireIcuClinical(user, req);
  const facilityId = access.facility.id;
  const now = new Date();
  const [units, admissions, alerts, equipment, shifts] = await Promise.all([
    prisma.icuUnit.findMany({ where: { facilityId, status: "ACTIVE" }, select: { id: true, name: true, parentId: true, specialty: true, capacity: true, wards: { select: { beds: { select: { status: true } } } } } }),
    prisma.icuAdmission.groupBy({ by: ["unitId"], where: { facilityId, status: { in: ["ACTIVE", "STEP_DOWN_PLANNED"] } }, _count: { _all: true } }),
    prisma.icuAlert.groupBy({ by: ["severity"], where: { facilityId, status: { in: ["OPEN", "ESCALATED"] } }, _count: { _all: true } }),
    prisma.icuEquipment.groupBy({ by: ["status"], where: { facilityId }, _count: { _all: true } }),
    prisma.nurseShift.groupBy({ by: ["icuUnitId"], where: { facilityId, icuUnitId: { not: null }, status: { in: ["SCHEDULED", "ACTIVE"] }, startsAt: { lte: now }, endsAt: { gt: now } }, _count: { _all: true } }),
  ]);
  const census = new Map(admissions.map((a) => [a.unitId, a._count._all]));
  const cover = new Map(shifts.map((s) => [s.icuUnitId, s._count._all]));
  return NextResponse.json({
    generatedAt: now.toISOString(),
    units: units.map((u) => {
      const beds = u.wards.flatMap((w) => w.beds);
      return { id: u.id, name: u.name, parentId: u.parentId, specialty: u.specialty, patients: census.get(u.id) ?? 0, capacity: u.capacity, beds: { total: beds.length, occupied: beds.filter((b) => b.status === "OCCUPIED").length, available: beds.filter((b) => b.status === "AVAILABLE").length }, nursesOnDuty: cover.get(u.id) ?? 0 };
    }),
    openAlerts: Object.fromEntries(alerts.map((a) => [a.severity, a._count._all])),
    equipment: Object.fromEntries(equipment.map((e) => [e.status, e._count._all])),
    note: "Alerts and counts are operational decision support. Clinical decisions remain with the treating team.",
  });
});
