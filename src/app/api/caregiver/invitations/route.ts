import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api";
import { pendingInvitationsFor } from "@/lib/caregiver/service";

// GET /api/caregiver/invitations — invitations sent to your email address that are waiting for your answer.
export const GET = withAuth(["PATIENT"], async (_req, { user }) => {
  return NextResponse.json({ invitations: await pendingInvitationsFor(user) });
});
