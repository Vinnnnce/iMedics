import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { averageLengthOfStayDays, occupancy } from "@/lib/his/beds";
import {
  admissionDepartmentFilter,
  assertDepartmentInScope,
  assertWardInDepartmentScope,
} from "@/lib/organization/department-scope";

// GET /api/facility/his/bed-board?departmentId=&wardId=&status=&acuity=
// Live ward map: wards, beds, current occupant, and occupancy / length-of-stay / turnover. Scoped to the caller's hospital.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const url = new URL(req.url);
  const departmentId = url.searchParams.get("departmentId") ?? undefined;
  const wardId = url.searchParams.get("wardId") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const departmentIds = access.departmentIds ?? null;
  assertDepartmentInScope(departmentIds, departmentId);
  await assertWardInDepartmentScope(access.facility.id, departmentIds, wardId);
  const since = new Date(Date.now() - 30 * 86_400_000);

  const wards = await prisma.ward.findMany({
    where: {
      facilityId: access.facility.id,
      ...(departmentId ? { departmentId } : departmentIds !== null ? { departmentId: { in: departmentIds } } : {}),
      ...(wardId ? { id: wardId } : {}),
    },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, code: true, departmentId: true, wardType: true, specialty: true, status: true, isolationCapable: true, genderPolicy: true,
      beds: {
        orderBy: { label: "asc" },
        select: {
          id: true, label: true, status: true, room: true, bedClass: true, capabilities: true, accessible: true, isolationReason: true, cleanedAt: true, notes: true,
          currentAdmission: { select: { id: true, admissionDate: true, patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true } } } },
        },
      },
    },
  });
  const wardIds = wards.map((ward) => ward.id);
  const bedIds = wards.flatMap((ward) => ward.beds.map((bed) => bed.id));
  const admissionScope = admissionDepartmentFilter(departmentIds === null ? null : wards);
  const [stays, turnovers, delayed] = await Promise.all([
    prisma.admission.findMany({
      where: { facilityId: access.facility.id, ...admissionScope, admissionDate: { gte: since } },
      select: { admissionDate: true, dischargedAt: true },
    }),
    prisma.bedEvent.count({
      where: {
        facilityId: access.facility.id,
        action: "MARK_CLEANED",
        createdAt: { gte: since },
        ...(departmentIds !== null ? { bedId: { in: bedIds } } : {}),
      },
    }),
    // Delayed discharge proxy: beds still CLEANING for more than 4 hours.
    prisma.bed.count({
      where: {
        facilityId: access.facility.id,
        status: "CLEANING",
        updatedAt: { lt: new Date(Date.now() - 4 * 3_600_000) },
        ...(departmentIds !== null ? { wardId: { in: wardIds } } : {}),
      },
    }),
  ]);

  const board = wards.map((ward) => {
    const beds = status ? ward.beds.filter((b) => b.status === status) : ward.beds;
    return {
      ...ward,
      beds: beds.map((b) => ({ ...b, occupant: b.currentAdmission ? { admissionId: b.currentAdmission.id, since: b.currentAdmission.admissionDate, patient: b.currentAdmission.patient } : null, currentAdmission: undefined })),
      occupancy: occupancy(ward.beds),
    };
  });
  const allBeds = wards.flatMap((w) => w.beds);
  return NextResponse.json({
    wards: board,
    summary: {
      ...occupancy(allBeds),
      averageLengthOfStayDays: averageLengthOfStayDays(stays.map((s) => ({ admittedAt: s.admissionDate, endedAt: s.dischargedAt }))),
      bedTurnovers30d: turnovers,
      delayedCleaning: delayed,
      definitions: {
        occupancyRate: "Occupied beds ÷ (all beds − blocked/maintenance/isolation/out-of-service beds), live.",
        averageLengthOfStayDays: "Mean (discharge − admission) in days over admissions started in the last 30 days that have been discharged.",
        bedTurnovers30d: "Count of beds returned to AVAILABLE after cleaning in the last 30 days.",
        delayedCleaning: "Beds in CLEANING for more than 4 hours (live).",
      },
      generatedAt: new Date().toISOString(),
    },
  });
});

