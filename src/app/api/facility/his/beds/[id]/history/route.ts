import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { assertWardInDepartmentScope } from "@/lib/organization/department-scope";

// GET /api/facility/his/beds/[id]/history — time-stamped movement/state history for one bed (newest first).
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const bed = await prisma.bed.findFirst({ where: { id, facilityId: access.facility.id }, select: { id: true, label: true, wardId: true } });
  if (!bed) throw notFound("Bed not found");
  await assertWardInDepartmentScope(access.facility.id, access.departmentIds ?? null, bed.wardId);
  const events = await prisma.bedEvent.findMany({ where: { bedId: id, facilityId: access.facility.id }, orderBy: { createdAt: "desc" }, take: 200 });
  return NextResponse.json({ bed, events });
});
