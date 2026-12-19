import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { assertWardInDepartmentScope, wardsInDepartmentScope } from "@/lib/organization/department-scope";

const schema = z.object({
  wardId: z.string().uuid(),
  maxPatientsPerNurse: z.number().int().min(1).max(60),
  minNursesPerShift: z.number().int().min(0).max(60).default(1),
  highAcuityThreshold: z.number().int().min(1).max(5).nullish(),
  maxHighAcuityPerNurse: z.number().int().min(1).max(60).nullish(),
});

// GET /api/facility/his/nursing/staffing-policy?wardId= — the hospital-approved policy for a ward (null = none configured).
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "RECORD_NURSING", req, ["HOSPITAL"]);
  const wardId = new URL(req.url).searchParams.get("wardId");
  const departmentIds = access.departmentIds ?? null;
  const wards = await wardsInDepartmentScope(access.facility.id, departmentIds);
  if (wardId) await assertWardInDepartmentScope(access.facility.id, departmentIds, wardId);
  const policies = await prisma.staffingPolicy.findMany({
    where: {
      facilityId: access.facility.id,
      ...(wardId ? { wardId } : wards ? { wardId: { in: wards.map((ward) => ward.id) } } : {}),
    },
  });
  return NextResponse.json({ policies });
});

// PUT /api/facility/his/nursing/staffing-policy — approve/replace a ward's policy. The approver is recorded; nothing is pre-filled.
export const PUT = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_STAFF", req, ["HOSPITAL"]);
  const body = await parseBody(req, schema);
  await assertWardInDepartmentScope(access.facility.id, access.departmentIds ?? null, body.wardId);
  if (!await prisma.ward.findFirst({ where: { id: body.wardId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("Ward not found");
  const data = {
    maxPatientsPerNurse: body.maxPatientsPerNurse, minNursesPerShift: body.minNursesPerShift,
    highAcuityThreshold: body.highAcuityThreshold ?? null, maxHighAcuityPerNurse: body.maxHighAcuityPerNurse ?? null,
    approvedById: user.id, approvedAt: new Date(),
  };
  const policy = await prisma.staffingPolicy.upsert({
    where: { wardId: body.wardId }, update: data, create: { facilityId: access.facility.id, wardId: body.wardId, ...data },
  });
  await auditHis(access, "STAFFING_POLICY_APPROVED", "StaffingPolicy", policy.id, req, { details: { wardId: body.wardId, ...data, approvedById: undefined } });
  return NextResponse.json({ policy });
});
