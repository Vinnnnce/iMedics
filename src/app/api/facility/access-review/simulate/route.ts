import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseQuery } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { notFound } from "@/lib/errors";
import { FACILITY_PERMISSIONS } from "@/lib/facility-staff";
import { explainPermission } from "@/lib/access-review";

const querySchema = z.object({ staffId: z.string().uuid(), permission: z.enum(FACILITY_PERMISSIONS as unknown as [string, ...string[]]) });

// GET /api/facility/access-review/simulate?staffId=&permission= — can this person do this, and why (or why not).
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_STAFF", req, { requireVerified: false });
  const q = parseQuery(req, querySchema);
  const member = await prisma.facilityStaff.findFirst({
    where: { id: q.staffId, facilityId: access.facility.id },
    select: { facilityRole: true, accessLevel: true, permissionOverrides: true },
  });
  if (!member) throw notFound("Staff member not found");
  return NextResponse.json(explainPermission(member, q.permission as never));
});
