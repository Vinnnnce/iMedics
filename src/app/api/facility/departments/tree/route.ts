import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { buildDepartmentTree, type DepartmentNode } from "@/lib/organization/tree";

// GET /api/facility/departments/tree — Hospital → Department → Subdepartment with live ward, bed, census and staff
// roll-ups (each node includes its descendants). Facility-scoped: only the caller's own hospital is ever read.
export const GET = withAuth(null, async (req, { user }) => {
  const { facility } = await requireFacilityAccess(user, null, req, { requireVerified: false });
  const [departments, wards, beds, staff] = await Promise.all([
    prisma.facilityDepartment.findMany({
      where: { facilityId: facility.id, archivedAt: null },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true, parentId: true, active: true, leadStaffId: true, deputyStaffId: true, sortOrder: true },
    }),
    prisma.ward.findMany({ where: { facilityId: facility.id }, select: { id: true, departmentId: true } }),
    prisma.bed.findMany({ where: { facilityId: facility.id }, select: { status: true, ward: { select: { departmentId: true } } } }),
    prisma.facilityStaff.groupBy({ by: ["departmentId"], where: { facilityId: facility.id, status: "ACTIVE" }, _count: { _all: true } }),
  ]);
  const tree = buildDepartmentTree(
    departments,
    wards.map((w) => ({ departmentId: w.departmentId })),
    beds.map((b) => ({ departmentId: b.ward.departmentId, status: b.status })),
    staff.map((s) => ({ departmentId: s.departmentId, count: s._count._all })),
  );
  const unassigned = tree.unassigned;
  return NextResponse.json({ departments: tree.roots satisfies DepartmentNode[], unassigned });
});
