import { prisma } from "@/lib/prisma";
import { conflict } from "@/lib/errors";
import { safeErrorMetadata } from "@/lib/safe-error";
import { deleteObject } from "@/lib/storage";
import { getCallProvider } from "./twilio";

export const CALL_CONSENT_VERSION = "2026-12-30";

/** A guest who has used their link and not agreed blocks recording until removed. */
const unconsentedGuest = (sessionId: string) =>
  prisma.callInvite.count({ where: { sessionId, status: "APPROVED", usedAt: { not: null }, recordingConsentAt: null } });

export async function startRecording(session: { id: string; roomName: string; recordingConsentAt: Date | null }) {
  if (!session.recordingConsentAt) throw conflict("The patient has not agreed to recording");
  if (await unconsentedGuest(session.id)) throw conflict("A guest has not agreed to be recorded");
  await getCallProvider().setRecording(session.roomName, true);
  // Re-check after the provider call: a withdrawal may have landed in between.
  const claimed = await prisma.callSession.updateMany({ where: { id: session.id, recordingConsentAt: { not: null } }, data: { recording: true } });
  if (claimed.count === 0) {
    await getCallProvider().setRecording(session.roomName, false);
    throw conflict("The patient withdrew consent");
  }
}

export async function stopRecording(session: { id: string; roomName: string }) {
  await getCallProvider().setRecording(session.roomName, false);
  await prisma.callSession.update({ where: { id: session.id }, data: { recording: false } });
}

/** Removes every captured copy of a session's audio, at the provider and in storage. */
export async function deleteSessionAudio(session: { id: string; roomSids: string[] }) {
  const provider = getCallProvider();
  for (const roomSid of session.roomSids) {
    for (const recording of await provider.listRecordings(roomSid)) await provider.deleteRecording(recording.sid);
  }
  const stored = await prisma.callAudio.findMany({ where: { sessionId: session.id } });
  for (const { storageKey } of stored) {
    await deleteObject(storageKey);
    await prisma.callAudio.delete({ where: { storageKey } });
  }
}

export const AUDIO_RETENTION_DAYS = 30;

export async function purgeExpiredCallAudio(now = new Date()) {
  const expired = await prisma.callSession.findMany({
    where: { createdAt: { lt: new Date(now.getTime() - AUDIO_RETENTION_DAYS * 86_400_000) }, roomSids: { isEmpty: false } },
    select: { id: true, roomSids: true },
    take: 50,
  });
  let purged = 0;
  for (const session of expired) {
    try {
      await deleteSessionAudio(session);
      // Nothing left to find, so later runs skip this session.
      await prisma.callSession.update({ where: { id: session.id }, data: { roomSids: [] } });
      purged += 1;
    } catch (error) {
      console.error("Call audio purge failed", safeErrorMetadata(error));
    }
  }
  return { purged };
}
