import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { logAiUsage } from "@/lib/ai/audit";
import { geminiModel } from "@/lib/ai/gemini";
import { assertAiAllowed } from "@/lib/ai/governance";
import { ApiError, badRequest, conflict } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { writeObject } from "@/lib/storage";
import { getConfiguredTranscriptionAdapter } from "@/lib/speech/transcription";
import { requireCallAppointment } from "@/lib/calls/access";
import { roleFromIdentity } from "@/lib/calls/provider";
import { CALL_CONSENT_VERSION } from "@/lib/calls/recording";
import { mergeTranscripts, type SpeakerTrack } from "@/lib/calls/transcript";
import { getCallProvider } from "@/lib/calls/twilio";

// Runs inside the request. Move to a queue if consultations outgrow this limit.
export const maxDuration = 300;

const SPEAKERS = { DOCTOR: "Doctor", PATIENT: "Patient" } as const;

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const appointment = await requireCallAppointment(user, id);
  const call = appointment.callSession;
  if (!call?.aiConsentAt || !call.recordingConsentAt) throw badRequest("The patient has not allowed AI notes");
  if (call.recording) throw conflict("Stop the recording first");

  const adapter = getConfiguredTranscriptionAdapter();
  if (adapter.provider !== "GEMINI") throw new ApiError(503, "Transcription is not configured");
  await assertAiAllowed({ feature: "CLINICAL_DOCUMENTATION", model: geminiModel() });

  const provider = getCallProvider();
  const recordings = (await Promise.all(call.roomSids.map((sid) => provider.listRecordings(sid)))).flat();
  if (recordings.length === 0) throw badRequest("There is no recording for this call");
  if (recordings.some((r) => !r.completed)) throw conflict("The recording is still being prepared. Try again shortly.");

  const tracks: SpeakerTrack[] = [];
  for (const recording of recordings) {
    const audio = await provider.downloadRecording(recording.sid);
    const storageKey = `consultation-audio/${call.id}/${recording.sid}.mka`;
    await writeObject(storageKey, audio, "audio/webm");
    await prisma.callAudio.upsert({ where: { storageKey }, create: { storageKey, sessionId: call.id }, update: {} });
    const role = roleFromIdentity(recording.identity);
    tracks.push({
      speaker: role ? SPEAKERS[role] : "Guest",
      offsetMs: recording.offsetMs,
      text: await adapter.transcribe({ sessionId: call.id, language: "en", audioFormat: "webm" }, audio),
    });
  }
  const text = mergeTranscripts(tracks);

  // The patient may have withdrawn while the audio was being processed.
  const current = await prisma.callSession.findUniqueOrThrow({ where: { id: call.id } });
  if (!current.aiConsentAt) throw conflict("The patient withdrew consent");

  const session =
    (await prisma.consultationSession.findFirst({ where: { appointmentId: id, doctorId: appointment.doctorId, status: { in: ["ACTIVE", "PAUSED"] } } })) ??
    (await prisma.consultationSession.create({
      data: { appointmentId: id, patientId: appointment.patientId, doctorId: appointment.doctorId, status: "ACTIVE", startedAt: new Date() },
    }));
  const consent = { status: "GRANTED" as const, recording: true, aiProcessing: true, consentVersion: CALL_CONSENT_VERSION, withdrawnAt: null };
  await prisma.consultationRecordingConsent.upsert({
    where: { sessionId: session.id },
    create: { ...consent, sessionId: session.id, patientId: appointment.patientId, capturedById: appointment.patient.userId ?? user.id },
    update: consent,
  });
  const version = (await prisma.consultationTranscript.count({ where: { sessionId: session.id } })) + 1;
  await prisma.consultationTranscript.create({ data: { sessionId: session.id, version, status: "READY", provider: adapter.provider, originalText: text } });

  // Our copy in storage is kept until the note is signed; the provider's copy is not needed.
  for (const recording of recordings) await provider.deleteRecording(recording.sid);

  await logAiUsage({ userId: user.id, feature: "CLINICAL_DOCUMENTATION", status: "COMPLETED", patientId: appointment.patientId, inputRefs: [session.id] });
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: "CALL_TRANSCRIBED", resourceType: "ConsultationSession", resourceId: session.id, req });
  return NextResponse.json({ sessionId: session.id });
}, { rateLimit: { scope: "call-transcript", limit: 6, windowSeconds: 60 * 60 } });
