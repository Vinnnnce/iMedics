import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";
import { detectConflicts, loadOverlapCandidates } from "@/lib/theatre/scheduling";
import { assertDepartmentInScope } from "@/lib/organization/department-scope";
import { badRequest } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  theatreId: z.string().uuid().nullish(),
  departmentId: z.string().uuid().nullish(),
  scheduledStart: z.coerce.date(),
  expectedMinutes: z.number().int().min(5).max(1440).default(60),
  staffIds: z.array(z.string().uuid()).max(20).default([]),
  equipment: z.array(z.string().max(80)).max(40).default([]),
  excludeOperationId: z.string().uuid().optional(),
});

// POST /api/facility/operations/conflicts — pre-flight check for the schedule form.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "VIEW_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const data = await parseBody(req, schema);
  assertDepartmentInScope(access.departmentIds, data.departmentId);
  if (data.departmentId) {
    const department = await prisma.facilityDepartment.findFirst({
      where: { id: data.departmentId, facilityId: access.facility.id, active: true, archivedAt: null },
      select: { id: true },
    });
    if (!department) throw badRequest("That department is not available at your facility");
  }
  if (data.theatreId) {
    const theatre = await prisma.operationTheatre.findFirst({
      where: { id: data.theatreId, facilityId: access.facility.id, active: true },
      select: { departmentId: true },
    });
    if (!theatre) throw badRequest("That theatre is not available at your facility");
    assertDepartmentInScope(access.departmentIds, theatre.departmentId);
  }
  if (access.departmentIds !== null && data.staffIds.length) {
    const staff = await prisma.facilityStaff.findMany({
      where: { id: { in: data.staffIds }, facilityId: access.facility.id, departmentId: { in: access.departmentIds }, status: "ACTIVE" },
      select: { id: true },
    });
    if (staff.length !== new Set(data.staffIds).size) throw badRequest("Every team member must belong to your department");
  }
  const start = data.scheduledStart;
  const end = new Date(start.getTime() + data.expectedMinutes * 60_000);
  const candidates = await loadOverlapCandidates(access.facility.id, start, end);
  const conflicts = detectConflicts({
    theatreId: data.theatreId ?? null,
    start, end,
    staffIds: data.staffIds,
    equipment: data.equipment,
    excludeOperationId: data.excludeOperationId,
    candidates,
  });
  return NextResponse.json({ conflicts, requiresOverride: conflicts.length > 0 });
});
