import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody } from "@/lib/api";
import {
  FACILITY_SELECTION_COOKIE,
  loadMembershipOverview,
  membershipDenied,
  primaryDenial,
} from "@/lib/facility-membership";

// GET /api/facility/memberships — the caller's own memberships by state, for the facility switcher and the
// "no access" recovery screen. Only the caller's own rows are returned; pending invitations expose the
// facility name and role, never the one-time token.
export const GET = withAuth(null, async (_req, { user }) => {
  const overview = await loadMembershipOverview(user);
  return NextResponse.json({
    active: overview.active,
    blocked: overview.blocked.map(({ staffId, facilityName, state, facilityRole }) => ({ staffId, facilityName, state, facilityRole })),
    pendingInvitations: overview.pendingInvitations,
    reason: overview.active.length === 0 ? primaryDenial(overview) : null,
  });
});

const selectSchema = z.object({ facilityId: z.string().uuid() });

// POST /api/facility/memberships — choose which facility to act for. The choice is stored in a cookie purely as
// a selector: every request still re-validates the membership, so a stale or forged value grants nothing.
export const POST = withAuth(null, async (req, { user }) => {
  const { facilityId } = await parseBody(req, selectSchema);
  const overview = await loadMembershipOverview(user);
  if (!overview.active.some((m) => m.facilityId === facilityId)) {
    throw membershipDenied("NOT_MEMBER_OF_FACILITY", { userId: user.id, facilityId });
  }
  const response = NextResponse.json({ ok: true, facilityId });
  response.cookies.set(FACILITY_SELECTION_COOKIE, facilityId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
});
