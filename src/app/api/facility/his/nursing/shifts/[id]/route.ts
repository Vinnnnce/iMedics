import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { canMoveShift, SHIFT_STATUSES, type ShiftStatus } from "@/lib/his/staffing";
import { assertWardInDepartmentScope } from "@/lib/organization/department-scope";

const schema = z.object({
  status: z.enum(SHIFT_STATUSES).optional(),
  /** Temporary reassignment to another ward (e.g. covering a gap). */
  wardId: z.string().uuid().nullish(),
  supervisorId: z.string().uuid().nullish(),
  notes: z.string().trim().max(500).nullish(),
  reason: z.string().trim().min(3).max(300).optional(),
});

// PATCH /api/facility/his/nursing/shifts/[id] — start/complete/cancel, record leave, or temporarily reassign.
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_STAFF", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const shift = await prisma.nurseShift.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!shift) throw notFound("Shift not found");
  const departmentIds = access.departmentIds ?? null;
  await assertWardInDepartmentScope(access.facility.id, departmentIds, shift.wardId);
  if (body.status && !canMoveShift(shift.status as ShiftStatus, body.status)) throw conflict(`A ${shift.status.toLowerCase()} shift cannot become ${body.status.toLowerCase()}`);
  if (body.status && ["CANCELLED", "LEAVE", "TEMP_REASSIGNED"].includes(body.status) && !body.reason) throw badRequest("A reason is required");
  if (departmentIds !== null && body.wardId !== undefined && !body.wardId) throw badRequest("A ward in your assigned department is required");
  if (body.wardId) await assertWardInDepartmentScope(access.facility.id, departmentIds, body.wardId);
  if (body.wardId && !await prisma.ward.findFirst({ where: { id: body.wardId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("Ward not found");

  const updated = await prisma.$transaction(async (tx) => {
    // Leaving or cancelling frees the nurse's patients: their assignments end so they surface on the unassigned list.
    if (body.status === "CANCELLED" || body.status === "LEAVE") {
      await tx.nurseAssignment.updateMany({ where: { shiftId: id, status: "ACTIVE" }, data: { status: "ENDED", endedAt: new Date(), reason: body.reason } });
    }
    return tx.nurseShift.update({
      where: { id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.wardId !== undefined ? { wardId: body.wardId } : {}),
        ...(body.supervisorId !== undefined ? { supervisorId: body.supervisorId } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });
  });
  await auditHis(access, "NURSE_SHIFT_UPDATED", "NurseShift", id, req, { details: { from: shift.status, to: body.status ?? null, wardId: body.wardId ?? null, reason: body.reason ?? null } });
  return NextResponse.json({ shift: updated });
});
