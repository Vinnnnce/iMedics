import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { findAccessiblePatient, getVerifiedDoctorProfile } from "@/lib/access";
import { badRequest } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

const startSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  consent: z.object({
    recording: z.boolean(),
    aiProcessing: z.boolean(),
  }),
});

// GET /api/consultations/sessions — doctors see their sessions, optionally for one patient.
export const GET = withAuth(["DOCTOR"], async (req, { user }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const url = new URL(req.url);
  const patientId = url.searchParams.get("patientId");
  const sessions = await prisma.consultationSession.findMany({
    where: {
      doctorId: doctor.id,
      ...(patientId ? { patientId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { consent: true, transcripts: { orderBy: { version: "desc" }, take: 1 } },
  });
  return NextResponse.json({ sessions });
});

// POST /api/consultations/sessions — start a clinician-owned consultation session.
export const POST = withAuth(["DOCTOR"], async (req, { user }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const data = await parseBody(req, startSchema);
  await findAccessiblePatient(user, data.patientId, { write: true });

  if (!data.consent.recording && data.consent.aiProcessing) {
    throw badRequest("AI processing consent requires recording consent to be granted");
  }

  if (data.appointmentId) {
    const appointment = await prisma.appointment.findFirst({
      where: { id: data.appointmentId, doctorId: doctor.id, patientId: data.patientId },
      select: { id: true, mode: true, callSession: { select: { recordingConsentAt: true, aiConsentAt: true } } },
    });
    // Online calls: only the patient's own choice counts, never the doctor's tick.
    if (appointment?.mode === "VIDEO") {
      data.consent = { recording: Boolean(appointment.callSession?.recordingConsentAt), aiProcessing: Boolean(appointment.callSession?.aiConsentAt) };
    }
    if (!appointment) throw badRequest("The appointment does not belong to this patient and doctor");
  }

  const existing = await prisma.consultationSession.findFirst({
    where: {
      doctorId: doctor.id,
      patientId: data.patientId,
      status: { in: ["ACTIVE", "PAUSED"] },
      ...(data.appointmentId ? { appointmentId: data.appointmentId } : {}),
    },
    include: { consent: true, transcripts: { orderBy: { version: "desc" }, take: 1 } },
  });
  if (existing) return NextResponse.json({ session: existing });

  const conversation = await prisma.conversation.upsert({
    where: { patientId_doctorId: { patientId: data.patientId, doctorId: doctor.id } },
    create: { patientId: data.patientId, doctorId: doctor.id },
    update: {},
    select: { id: true },
  });

  const session = await prisma.$transaction(async (tx) => {
    const created = await tx.consultationSession.create({
      data: {
        patientId: data.patientId,
        doctorId: doctor.id,
        appointmentId: data.appointmentId ?? null,
        conversationId: conversation.id,
        status: "ACTIVE",
        startedAt: new Date(),
      },
    });
    await tx.consultationRecordingConsent.create({
      data: {
        sessionId: created.id,
        patientId: data.patientId,
        capturedById: user.id,
        status: data.consent.recording ? "GRANTED" : "DECLINED",
        consentVersion: "2026-12-24",
        recording: data.consent.recording,
        aiProcessing: data.consent.aiProcessing,
      },
    });
    return tx.consultationSession.findUniqueOrThrow({
      where: { id: created.id },
      include: { consent: true, transcripts: true },
    });
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: data.patientId,
    action: "CONSULTATION_SESSION_STARTED",
    resourceType: "ConsultationSession",
    resourceId: session.id,
    details: {
      appointmentId: data.appointmentId ?? null,
      recording: data.consent.recording,
      aiProcessing: data.consent.aiProcessing,
    },
    req,
  });

  return NextResponse.json({ session }, { status: 201 });
});
