import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { daysUntil, staffingBoard } from "@/lib/his/staffing";
import { assertWardInDepartmentScope } from "@/lib/organization/department-scope";

// GET /api/facility/his/nursing/board?wardId= — live nursing assignment board for one ward: census, acuity, nurse loads,
// unassigned patients, staffing gaps against the hospital's approved policy, overdue tasks, and credential expiry.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "RECORD_NURSING", req, ["HOSPITAL"]);
  const wardId = new URL(req.url).searchParams.get("wardId");
  if (!wardId) throw badRequest("wardId is required");
  await assertWardInDepartmentScope(access.facility.id, access.departmentIds ?? null, wardId);
  const ward = await prisma.ward.findFirst({ where: { id: wardId, facilityId: access.facility.id }, select: { id: true, name: true } });
  if (!ward) throw notFound("Ward not found");
  const now = new Date();

  const [beds, shifts, policy] = await Promise.all([
    prisma.bed.findMany({
      where: { wardId, facilityId: access.facility.id, status: "OCCUPIED" },
      select: { id: true, label: true, currentAdmission: { select: { id: true, patientId: true, patient: { select: { firstName: true, lastName: true, caseNumber: true } } } } },
    }),
    prisma.nurseShift.findMany({
      where: { facilityId: access.facility.id, wardId, status: { in: ["SCHEDULED", "ACTIVE", "TEMP_REASSIGNED"] }, startsAt: { lte: now }, endsAt: { gt: now } },
      include: {
        staff: { select: { id: true, fullName: true, credentials: { select: { type: true, verificationStatus: true, expiryDate: true } } } },
        assignments: { where: { status: "ACTIVE" }, select: { admissionId: true, acuity: true } },
      },
    }),
    prisma.staffingPolicy.findUnique({ where: { wardId } }),
  ]);
  const admissionIds = beds.flatMap((b) => (b.currentAdmission ? [b.currentAdmission.id] : []));
  const patientIds = beds.flatMap((b) => (b.currentAdmission ? [b.currentAdmission.patientId] : []));
  const [overdue, assignments] = await Promise.all([
    prisma.nursingTask.count({ where: { facilityId: access.facility.id, patientId: { in: patientIds }, status: { in: ["DUE", "IN_PROGRESS"] }, dueAt: { lt: now } } }),
    prisma.nurseAssignment.findMany({ where: { admissionId: { in: admissionIds }, status: "ACTIVE", shift: { endsAt: { gt: now } } }, select: { admissionId: true, acuity: true } }),
  ]);
  // Patient acuity = the highest acuity score any current assignment recorded for them (null = not scored).
  const acuityByAdmission = new Map<string, number>();
  for (const a of assignments) if (a.acuity != null) acuityByAdmission.set(a.admissionId, Math.max(a.acuity, acuityByAdmission.get(a.admissionId) ?? 0));

  const expiring = shifts.flatMap((s) =>
    s.staff.credentials.filter((c) => c.type === "NURSING_LICENCE" && c.expiryDate && daysUntil(c.expiryDate, now) <= 60)
      .map((c) => ({ staffId: s.staff.id, name: s.staff.fullName, daysLeft: daysUntil(c.expiryDate!, now) })));

  const board = staffingBoard({
    patients: admissionIds.map((id) => ({ admissionId: id, acuity: acuityByAdmission.get(id) ?? null })),
    nurses: shifts.map((s) => ({ staffId: s.staff.id, name: s.staff.fullName, shiftId: s.id, patients: s.assignments })),
    policy, overdueTasks: overdue, credentialsExpiringDays: expiring,
  });
  return NextResponse.json({
    ward, generatedAt: now.toISOString(), policy,
    beds: beds.map((b) => ({ id: b.id, label: b.label, admissionId: b.currentAdmission?.id ?? null, patient: b.currentAdmission?.patient ?? null, acuity: b.currentAdmission ? acuityByAdmission.get(b.currentAdmission.id) ?? null : null })),
    ...board,
  });
});
