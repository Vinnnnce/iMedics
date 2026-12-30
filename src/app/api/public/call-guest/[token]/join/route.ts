import { NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { clientFingerprint, enforceRateLimit } from "@/lib/rate-limit";
import { assertSameOriginWrite } from "@/lib/request-security";
import { redeemInvite } from "@/lib/calls/guests";
import { codeSchema } from "@/lib/messaging/phone";

// Public route: the unguessable link plus a code sent to the invited phone are the credential.
export const POST = apiHandler<{ token: string }>(async (req, { params }) => {
  assertSameOriginWrite(req);
  await enforceRateLimit({ scope: "call-guest-join", limit: 8, windowSeconds: 10 * 60 }, clientFingerprint(req));
  const { code, agreesToRecording } = await parseBody(req, z.object({ code: codeSchema, agreesToRecording: z.boolean().default(false) }));
  const { patientId, inviteId, ...credentials } = await redeemInvite((await params).token, code, agreesToRecording);
  await writeAudit({ patientId, action: "CALL_GUEST_JOINED", resourceType: "call_invites", resourceId: inviteId, req });
  return NextResponse.json(credentials);
});
