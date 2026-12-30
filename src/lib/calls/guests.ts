import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ApiError, conflict, notFound } from "@/lib/errors";
import { availableChannels, getMessagingProvider } from "@/lib/messaging/twilio";
import { callBlockReason, callWindow } from "./rules";
import { guestIdentity } from "./provider";
import { stopRecording } from "./recording";
import { getCallProvider } from "./twilio";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** What participants see about an invite. The phone number and token never leave the server. */
export const inviteSelect = { id: true, name: true, role: true, status: true, usedAt: true } as const;

/** Guest links are delivered by SMS and confirmed with a code, so both must be configured. */
export function assertGuestInvitesConfigured() {
  if (!availableChannels().includes("SMS") || !process.env.NEXT_PUBLIC_APP_URL) {
    throw new ApiError(503, "Guest invitations are not configured yet");
  }
}

/** Patient approval: mints the single-use link and texts it to the guest. */
export async function approveInvite(inviteId: string) {
  assertGuestInvitesConfigured();
  const token = randomBytes(32).toString("base64url");
  const claimed = await prisma.callInvite.updateMany({ where: { id: inviteId, status: "PENDING" }, data: { status: "APPROVED", tokenHash: hashToken(token) } });
  if (claimed.count === 0) throw conflict("This invitation is no longer waiting for approval");

  const { phone } = await prisma.callInvite.findUniqueOrThrow({ where: { id: inviteId }, select: { phone: true } });
  const link = `${process.env.NEXT_PUBLIC_APP_URL!.replace(/\/$/, "")}/join/${token}`;
  try {
    await getMessagingProvider().send({ channel: "SMS", to: phone, body: `You have been invited to a Medic1905 call. Join: ${link}`, variables: {} });
  } catch (error) {
    // Nothing reached the guest, so let the patient approve again.
    await prisma.callInvite.update({ where: { id: inviteId }, data: { status: "PENDING", tokenHash: null } });
    throw error;
  }
}

/** A link that is approved, unused and attached to a call that is open now. */
export async function findOpenInvite(token: string) {
  const invite = await prisma.callInvite.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { session: { include: { appointment: { include: { payment: { select: { status: true } } } } } } },
  });
  if (!invite || invite.status !== "APPROVED" || invite.usedAt || invite.session.endedAt) throw notFound("This invitation link is no longer valid");
  const blocked = callBlockReason(invite.session.appointment);
  if (blocked) throw conflict(blocked);
  return invite;
}

export async function redeemInvite(token: string, code: string, agreesToRecording: boolean) {
  const invite = await findOpenInvite(token);
  if (!(await getMessagingProvider().checkVerification(invite.phone, code))) throw conflict("That code is wrong or has expired");

  const provider = getCallProvider();
  const roomSid = await provider.ensureRoom(invite.session.roomName);
  if (!invite.session.roomSids.includes(roomSid)) {
    await prisma.callSession.update({ where: { id: invite.sessionId }, data: { roomSids: { push: roomSid } } });
  }
  // A guest who has not agreed pauses any recording before they can be heard.
  if (!agreesToRecording) await stopRecording(invite.session);
  const claimed = await prisma.callInvite.updateMany({ where: { id: invite.id, usedAt: null, status: "APPROVED" }, data: { usedAt: new Date(), recordingConsentAt: agreesToRecording ? new Date() : null } });
  if (claimed.count === 0) throw conflict("This invitation link has already been used");

  const ttlSeconds = Math.max(60, Math.floor((callWindow(invite.session.appointment).closesAt.getTime() - Date.now()) / 1000));
  return {
    roomName: invite.session.roomName,
    token: provider.issueToken({ roomName: invite.session.roomName, identity: guestIdentity(invite.id), ttlSeconds }),
    patientId: invite.session.appointment.patientId,
    inviteId: invite.id,
  };
}
