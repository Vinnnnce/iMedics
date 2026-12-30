import { NextResponse } from "next/server";
import type { CallEventType } from "@prisma/client";
import { apiHandler } from "@/lib/api";
import { forbidden } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { roleFromIdentity } from "@/lib/calls/provider";
import { getCallProvider } from "@/lib/calls/twilio";

const EVENT_TYPES: Record<string, CallEventType> = {
  "participant-connected": "JOINED",
  "participant-disconnected": "LEFT",
  "room-ended": "ROOM_ENDED",
};

// Public route: the Twilio signature is the credential.
export const POST = apiHandler(async (req) => {
  const params: Record<string, string> = {};
  for (const [key, value] of await req.formData()) params[key] = String(value);

  // Sign against the configured public URL; req.url can differ behind a proxy.
  const url = `${process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "")}/api/webhooks/twilio/video`;
  if (!getCallProvider().isValidWebhook(req.headers.get("x-twilio-signature"), url, params)) {
    throw forbidden("Invalid signature");
  }

  const type = EVENT_TYPES[params.StatusCallbackEvent];
  const session = type && (await prisma.callSession.findUnique({ where: { roomName: params.RoomName ?? "" }, select: { id: true } }));
  if (session) {
    const occurredAt = new Date(params.Timestamp || Date.now());
    await prisma.callEvent.createMany({
      data: [{
        sessionId: session.id,
        type,
        participant: roleFromIdentity(params.ParticipantIdentity),
        // Retries repeat these values, so duplicates are dropped.
        providerKey: [params.RoomSid, params.StatusCallbackEvent, params.ParticipantSid ?? "", params.Timestamp ?? ""].join(":"),
        occurredAt,
      }],
      skipDuplicates: true,
    });
  }
  return new NextResponse(null, { status: 204 });
});
