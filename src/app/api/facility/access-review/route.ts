import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { effectivePermissions } from "@/lib/facility-auth";
import { FACILITY_ROLE_LABEL } from "@/lib/facility-staff";
import { FLAG_LABEL, reviewFlags } from "@/lib/access-review";

// GET /api/facility/access-review — everyone with access to this facility, what they can do, and what deserves a second look.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_STAFF", req, { requireVerified: false });
  const now = new Date();
  const rows = await prisma.facilityStaff.findMany({
    where: { facilityId: access.facility.id },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: {
      id: true, status: true, facilityRole: true, accessLevel: true, permissionOverrides: true, lastLoginAt: true, accessExpiresAt: true, inviteExpiresAt: true, createdAt: true,
      email: true, fullName: true,
    },
  });
  const staff = rows.map((r) => {
    const flags = reviewFlags(r, now);
    return {
      id: r.id, name: r.fullName, email: r.email, role: FACILITY_ROLE_LABEL[r.facilityRole], status: r.status,
      accessLevel: r.accessLevel, lastLoginAt: r.lastLoginAt, accessExpiresAt: r.accessExpiresAt,
      permissionCount: effectivePermissions(r).length, flags: flags.map((f) => ({ code: f, label: FLAG_LABEL[f] })),
    };
  });
  return NextResponse.json({ generatedAt: now, staff, needingReview: staff.filter((s) => s.flags.length > 0 && !(s.flags.length === 1 && s.flags[0].code === "SENSITIVE_ACCESS")).length });
});
