import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody } from "@/lib/api";
import { activatePreRegisteredStaff } from "@/lib/facility-invitations";
import { FACILITY_SELECTION_COOKIE } from "@/lib/facility-membership";
import { POLICY_RELEASE } from "@/lib/legal/release";
import { enforceAnonymousRateLimit, enforceRateLimit } from "@/lib/rate-limit";
import { enforceMfaPolicy } from "@/lib/security/mfa-policy";

const schema = z.object({
  code: z.string().trim().toLowerCase().regex(/^(?:[a-z0-9]{8}|[a-f0-9]{64})$/, "Enter the complete activation code"),
  termsAccepted: z.literal(true),
  privacyAccepted: z.literal(true),
  policyVersion: z.literal(POLICY_RELEASE.version),
});

const limit = { scope: "staff-activation", limit: 10, windowSeconds: 600 };

export const POST = withAuth(null, async (req, { user }) => {
  await enforceAnonymousRateLimit(limit, req, { failOpen: false });
  await enforceRateLimit(limit, `user-${user.id}`, { failOpen: false });
  if (user.onboardingComplete) await enforceMfaPolicy(user);
  const { code } = await parseBody(req, schema);
  const staff = await activatePreRegisteredStaff(user, code);
  const response = NextResponse.json({ facilityId: staff.facilityId });
  response.cookies.set(FACILITY_SELECTION_COOKIE, staff.facilityId, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}, { allowOnboarding: true });
