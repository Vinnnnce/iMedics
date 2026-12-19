import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { credentialProblem, SHIFT_KINDS } from "@/lib/his/staffing";
import { assertWardInDepartmentScope, wardsInDepartmentScope } from "@/lib/organization/department-scope";

const createSchema = z.object({
  staffId: z.string().uuid(),
  kind: z.enum(SHIFT_KINDS),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  wardId: z.string().uuid().nullish(),
  icuUnitId: z.string().uuid().nullish(),
  supervisorId: z.string().uuid().nullish(),
  notes: z.string().trim().max(500).nullish(),
}).refine((v) => v.endsAt > v.startsAt, { message: "Shift must end after it starts", path: ["endsAt"] })
  .refine((v) => v.endsAt.getTime() - v.startsAt.getTime() <= 24 * 3_600_000, { message: "A shift cannot exceed 24 hours", path: ["endsAt"] });

// GET /api/facility/his/nursing/shifts?wardId=&from=&to=&staffId= — roster for a ward/period.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "RECORD_NURSING", req, ["HOSPITAL"]);
  const q = new URL(req.url).searchParams;
  const from = q.get("from") ? new Date(q.get("from")!) : new Date(Date.now() - 86_400_000);
  const to = q.get("to") ? new Date(q.get("to")!) : new Date(Date.now() + 7 * 86_400_000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw badRequest("Invalid date range");
  const departmentIds = access.departmentIds ?? null;
  const wards = await wardsInDepartmentScope(access.facility.id, departmentIds);
  const wardId = q.get("wardId");
  if (wardId) await assertWardInDepartmentScope(access.facility.id, departmentIds, wardId);
  const shifts = await prisma.nurseShift.findMany({
    where: {
      facilityId: access.facility.id, startsAt: { lt: to }, endsAt: { gt: from },
      ...(wardId ? { wardId } : wards ? { wardId: { in: wards.map((ward) => ward.id) } } : {}),
      ...(q.get("staffId") ? { staffId: q.get("staffId")! } : {}),
    },
    orderBy: { startsAt: "asc" }, take: 500,
    include: { staff: { select: { id: true, fullName: true, professionalTitle: true } }, ward: { select: { id: true, name: true } } },
  });
  return NextResponse.json({ shifts });
});

// POST /api/facility/his/nursing/shifts — roster a nurse. Validates facility membership, licence, and overlap.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_STAFF", req, ["HOSPITAL"]);
  const body = await parseBody(req, createSchema);
  const departmentIds = access.departmentIds ?? null;
  if (departmentIds !== null && !body.wardId) throw badRequest("A ward in your assigned department is required");
  await assertWardInDepartmentScope(access.facility.id, departmentIds, body.wardId);
  const staff = await prisma.facilityStaff.findFirst({
    where: { id: body.staffId, facilityId: access.facility.id },
    select: { id: true, status: true, facilityRole: true, credentials: { select: { type: true, verificationStatus: true, expiryDate: true } } },
  });
  if (!staff) throw notFound("Staff member not found in this facility");
  if (staff.status !== "ACTIVE") throw conflict("Only active staff can be rostered");
  if (!["NURSE", "FACILITY_MANAGER", "DEPARTMENT_HEAD", "OWNER"].includes(staff.facilityRole)) throw badRequest("Only nursing staff can be rostered to wards");
  if (body.kind !== "ON_CALL") {
    const problem = credentialProblem(staff.credentials, body.endsAt);
    if (problem) throw conflict(`Cannot roster this nurse: ${problem}`);
  }
  if (body.wardId && !await prisma.ward.findFirst({ where: { id: body.wardId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("Ward not found");
  if (body.icuUnitId && !await prisma.icuUnit.findFirst({ where: { id: body.icuUnitId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("ICU unit not found");
  if (body.supervisorId && !await prisma.facilityStaff.findFirst({ where: { id: body.supervisorId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true } })) throw notFound("Supervisor not found in this facility");
  const clash = await prisma.nurseShift.findFirst({
    where: { staffId: staff.id, status: { not: "CANCELLED" }, startsAt: { lt: body.endsAt }, endsAt: { gt: body.startsAt } }, select: { id: true },
  });
  if (clash) throw conflict("This nurse already has an overlapping shift");
  try {
    const shift = await prisma.nurseShift.create({
      data: {
        facilityId: access.facility.id, staffId: staff.id, kind: body.kind, startsAt: body.startsAt, endsAt: body.endsAt,
        wardId: body.wardId ?? null, icuUnitId: body.icuUnitId ?? null, supervisorId: body.supervisorId ?? null, notes: body.notes ?? null, createdById: user.id,
      },
    });
    await auditHis(access, "NURSE_SHIFT_CREATED", "NurseShift", shift.id, req, { details: { staffId: staff.id, wardId: body.wardId ?? null } });
    return NextResponse.json({ shift }, { status: 201 });
  } catch (error) {
    // The database exclusion constraint is the final guard against two concurrent requests double-rostering a nurse.
    if (String((error as Error)?.message).includes("nurse_shifts_no_overlap")) throw conflict("This nurse already has an overlapping shift");
    throw error;
  }
});
