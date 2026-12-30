import type { CallParticipantRole } from "@prisma/client";

export interface CallRecording {
  sid: string;
  identity: string;
  /** Milliseconds from a clock shared by the room's tracks, for interleaving speakers. */
  offsetMs: number;
  completed: boolean;
}

/** Routes depend on this, never on a vendor SDK. */
export interface CallProvider {
  /** Returns the provider's id for the open room. */
  ensureRoom(roomName: string): Promise<string>;
  /** Audio only, never video. */
  setRecording(roomName: string, on: boolean): Promise<void>;
  listRecordings(roomSid: string): Promise<CallRecording[]>;
  downloadRecording(recordingSid: string): Promise<Uint8Array>;
  deleteRecording(recordingSid: string): Promise<void>;
  issueToken(input: { roomName: string; identity: string; ttlSeconds: number }): string;
  endRoom(roomName: string): Promise<void>;
  removeParticipant(roomName: string, identity: string): Promise<void>;
  isValidWebhook(signature: string | null, url: string, params: Record<string, string>): boolean;
}

/** Opaque provider identity: no names or emails leave the platform. */
export const callIdentity = (role: CallParticipantRole, sessionId: string) => `${role}.${sessionId}`;

export const guestIdentity = (inviteId: string) => `GUEST.${inviteId}`;

export function roleFromIdentity(identity: string | undefined): CallParticipantRole | null {
  const role = identity?.split(".")[0];
  return role === "PATIENT" || role === "DOCTOR" ? role : null;
}
