import twilio from "twilio";
import { ApiError } from "@/lib/errors";
import { twilioClient, twilioConfig } from "@/lib/twilio-config";
import type { CallProvider } from "./provider";

const ROOM_EXISTS = 53113;

const statusOf = (error: unknown) => error as { status?: number; code?: number };

export function getCallProvider(): CallProvider {
  const env = twilioConfig();
  const client = twilioClient();
  const region = process.env.TWILIO_VIDEO_REGION || "ie1";

  return {
    async ensureRoom(roomName) {
      const openRoom = async () => (await client.video.v1.rooms(roomName).fetch()).sid;
      try {
        return await openRoom();
      } catch (error) {
        if (statusOf(error).status !== 404) throw error;
      }
      const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
      try {
        const room = await client.video.v1.rooms.create({
          uniqueName: roomName,
          type: "group",
          mediaRegion: region,
          maxParticipants: 3, // patient, doctor and one invited guest
          recordParticipantsOnConnect: false, // only an explicit, consented start records
          ...(appUrl ? { statusCallback: `${appUrl}/api/webhooks/twilio/video`, statusCallbackMethod: "POST" } : {}),
        });
        return room.sid;
      } catch (error) {
        // Both parties can arrive at once; the other request created it.
        if (statusOf(error).code !== ROOM_EXISTS) throw error;
        return openRoom();
      }
    },
    async setRecording(roomName, on) {
      try {
        const room = await client.video.v1.rooms(roomName).fetch();
        const stopAll = { type: "exclude", all: true };
        await client.video.v1.rooms(room.sid).recordingRules.update({ rules: on ? [stopAll, { type: "include", kind: "audio" }] : [stopAll] });
      } catch (error) {
        // A closed room records nothing, so stopping it has already happened.
        if (/trial account/i.test((error as Error).message ?? "")) {
          throw new ApiError(503, "Recording is not available on this Twilio account. Upgrade the account to turn it on.");
        }
        if (on || statusOf(error).status !== 404) throw error;
      }
    },
    async listRecordings(roomSid) {
      const recordings = await client.video.v1.recordings.list({ groupingSid: [roomSid] });
      const identities = new Map<string, string>();
      const result = [];
      for (const recording of recordings) {
        if (recording.type !== "audio" || recording.status === "deleted") continue;
        const participantSid = String((recording.groupingSids as { participant_sid?: string }).participant_sid);
        if (!identities.has(participantSid)) {
          identities.set(participantSid, (await client.video.v1.rooms(roomSid).participants(participantSid).fetch()).identity);
        }
        result.push({ sid: recording.sid, identity: identities.get(participantSid)!, offsetMs: Number(recording.offset), completed: recording.status === "completed" });
      }
      return result;
    },
    async downloadRecording(recordingSid) {
      const response = await client.request({ method: "get", uri: `https://video.twilio.com/v1/Recordings/${recordingSid}/Media`, allowRedirects: false });
      const location = (response.body as { redirect_to?: string }).redirect_to;
      if (!location) throw new Error("The recording has no media location");
      const media = await fetch(location, { signal: AbortSignal.timeout(120_000) });
      if (!media.ok) throw new Error(`Recording download failed with ${media.status}`);
      return new Uint8Array(await media.arrayBuffer());
    },
    async deleteRecording(recordingSid) {
      try {
        await client.video.v1.recordings(recordingSid).remove();
      } catch (error) {
        if (statusOf(error).status !== 404) throw error;
      }
    },
    issueToken({ roomName, identity, ttlSeconds }) {
      const { AccessToken } = twilio.jwt;
      const token = new AccessToken(env.accountSid, env.apiKey, env.apiSecret, { identity, ttl: ttlSeconds });
      token.addGrant(new AccessToken.VideoGrant({ room: roomName }));
      return token.toJwt();
    },
    async endRoom(roomName) {
      try {
        await client.video.v1.rooms(roomName).update({ status: "completed" });
      } catch (error) {
        if (statusOf(error).status !== 404) throw error;
      }
    },
    async removeParticipant(roomName, identity) {
      try {
        await client.video.v1.rooms(roomName).participants(identity).update({ status: "disconnected" });
      } catch (error) {
        if (statusOf(error).status !== 404) throw error;
      }
    },
    isValidWebhook(signature, url, params) {
      return Boolean(signature) && twilio.validateRequest(env.authToken, signature as string, url, params);
    },
  };
}
