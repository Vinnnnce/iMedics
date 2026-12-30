import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { badRequest } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireCallAppointment } from "@/lib/calls/access";
import { CALL_CONSENT_VERSION, deleteSessionAudio, stopRecording } from "@/lib/calls/recording";

export const GET = withAuth<{ id: string }>(["PATIENT", "DOCTOR"], async (_req, { user, params }) => {
  const { callSession } = await requireCallAppointment(user, parseId((await params).id));
  return NextResponse.json({
    recording: Boolean(callSession?.recordingConsentAt),
    aiProcessing: Boolean(callSession?.aiConsentAt),
    active: Boolean(callSession?.recording),
  });
});

const bodySchema = z.object({ recording: z.boolean(), aiProcessing: z.boolean() });

// Only the patient can give or withdraw consent; declining never blocks the consultation.
export const PUT = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const choice = await parseBody(req, bodySchema);
  if (choice.aiProcessing && !choice.recording) throw badRequest("AI notes need recording to be allowed");
  const appointment = await requireCallAppointment(user, id);
  const now = new Date();

  const session = await prisma.callSession.upsert({
    where: { appointmentId: id },
    create: { appointmentId: id, roomName: `appt-${id}`, recordingConsentAt: choice.recording ? now : null, aiConsentAt: choice.aiProcessing ? now : null },
    update: { recordingConsentAt: choice.recording ? now : null, aiConsentAt: choice.aiProcessing ? now : null },
  });

  // Consultation records created from this call must follow the latest choice.
  if (!choice.recording || !choice.aiProcessing) {
    await prisma.consultationRecordingConsent.updateMany({
      where: { session: { appointmentId: id }, status: "GRANTED" },
      data: { status: "WITHDRAWN", recording: false, aiProcessing: false, withdrawnAt: now },
    });
  }
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: "CALL_CONSENT_UPDATED", resourceType: "call_sessions", resourceId: session.id, details: { ...choice, version: CALL_CONSENT_VERSION }, req });

  if (!choice.recording) {
    if (session.recording) await stopRecording(session);
    if (session.roomSids.length) await deleteSessionAudio(session);
  }
  return NextResponse.json(choice);
});
