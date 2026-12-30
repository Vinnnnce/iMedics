import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/api";
import { clientFingerprint, enforceRateLimit } from "@/lib/rate-limit";
import { assertSameOriginWrite } from "@/lib/request-security";
import { findOpenInvite } from "@/lib/calls/guests";
import { getMessagingProvider } from "@/lib/messaging/twilio";

// Public route: the unguessable link plus a code sent to the invited phone are the credential.
export const POST = apiHandler<{ token: string }>(async (req, { params }) => {
  assertSameOriginWrite(req);
  await enforceRateLimit({ scope: "call-guest-code", limit: 3, windowSeconds: 10 * 60 }, clientFingerprint(req));
  const invite = await findOpenInvite((await params).token);
  await getMessagingProvider().startVerification(invite.phone);
  return NextResponse.json({ sentTo: `•••${invite.phone.slice(-4)}` });
});
