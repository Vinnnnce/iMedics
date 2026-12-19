import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { admissionDepartmentFilter, wardsInDepartmentScope } from "@/lib/organization/department-scope";

const schema = z.object({ reason: z.string().trim().min(3).max(300) });

// DELETE /api/facility/his/nursing/assignments/[id] — end an assignment (handover, reassignment). History is kept.
export const DELETE = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const { reason } = await parseBody(req, schema);
  const row = await prisma.nurseAssignment.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!row) throw notFound("Assignment not found");
  if (row.status !== "ACTIVE") throw conflict("Assignment already ended");
  const departmentIds = access.departmentIds ?? null;
  if (departmentIds !== null) {
    const departmentWards = await wardsInDepartmentScope(access.facility.id, departmentIds);
    const admission = await prisma.admission.findFirst({
      where: {
        id: row.admissionId,
        facilityId: access.facility.id,
        ...admissionDepartmentFilter(departmentWards),
      },
      select: { id: true },
    });
    if (!admission) throw notFound("Assignment not found");
  }
  await prisma.nurseAssignment.update({ where: { id }, data: { status: "ENDED", endedAt: new Date(), reason } });
  await auditHis(access, "NURSE_ASSIGNMENT_ENDED", "NurseAssignment", id, req, { details: { reason } });
  return NextResponse.json({ ok: true });
});
