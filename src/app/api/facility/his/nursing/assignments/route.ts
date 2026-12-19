import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { checkAssignment } from "@/lib/his/staffing";
import {
  admissionDepartmentFilter,
  assertWardInDepartmentScope,
  wardsInDepartmentScope,
} from "@/lib/organization/department-scope";

const schema = z.object({
  shiftId: z.string().uuid(),
  admissionId: z.string().uuid(),
  acuity: z.number().int().min(1).max(5).nullish(),
  /** Required to proceed past warnings (ward mismatch, approved-policy limits). Never bypasses blockers. */
  overrideReason: z.string().trim().min(5).max(300).optional(),
});

// POST /api/facility/his/nursing/assignments — allocate a nurse to a patient/bed for a shift.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const body = await parseBody(req, schema);
  const departmentIds = access.departmentIds ?? null;
  const departmentWards = await wardsInDepartmentScope(access.facility.id, departmentIds);
  const admissionScope = admissionDepartmentFilter(departmentWards);
  const [shift, admission] = await Promise.all([
    prisma.nurseShift.findFirst({
      where: { id: body.shiftId, facilityId: access.facility.id },
      include: { staff: { select: { id: true, status: true, facilityRole: true, credentials: { select: { type: true, verificationStatus: true, expiryDate: true } } } } },
    }),
    prisma.admission.findFirst({
      where: { id: body.admissionId, facilityId: access.facility.id, status: "ACTIVE", ...admissionScope },
      select: { id: true, currentBedId: true, currentWardId: true },
    }),
  ]);
  if (!shift) throw notFound("Shift not found");
  if (!admission) throw notFound("Active admission not found");
  await assertWardInDepartmentScope(access.facility.id, departmentIds, shift.wardId);

  const [existing, policy] = await Promise.all([
    prisma.nurseAssignment.findMany({ where: { shiftId: shift.id, status: "ACTIVE" }, select: { admissionId: true, acuity: true } }),
    shift.wardId ? prisma.staffingPolicy.findUnique({ where: { wardId: shift.wardId } }) : null,
  ]);
  const verdict = checkAssignment({
    nurse: shift.staff, shift, bedWardId: admission.currentWardId, credentials: shift.staff.credentials,
    existing, admissionId: admission.id, acuity: body.acuity ?? null, policy, at: new Date(),
  });
  if (verdict.blockers.length) throw conflict(verdict.blockers.join("; "));
  if (verdict.warnings.length && !body.overrideReason) throw conflict(`${verdict.warnings.join("; ")}. A ward manager must provide an override reason to proceed.`);

  try {
    const assignment = await prisma.nurseAssignment.create({
      data: {
        facilityId: access.facility.id, shiftId: shift.id, admissionId: admission.id, bedId: admission.currentBedId, nurseId: shift.staffId,
        acuity: body.acuity ?? null, assignedById: user.id, reason: body.overrideReason ?? null,
      },
    });
    await auditHis(access, "NURSE_ASSIGNED", "NurseAssignment", assignment.id, req, {
      details: { shiftId: shift.id, admissionId: admission.id, warnings: verdict.warnings, override: body.overrideReason ?? null },
    });
    return NextResponse.json({ assignment, warnings: verdict.warnings }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw conflict("Patient is already assigned to this nurse for this shift");
    throw error;
  }
});
