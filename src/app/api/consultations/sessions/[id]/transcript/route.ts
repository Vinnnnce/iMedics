import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

const schema = z.object({
  originalText: z.string().trim().min(1).max(100000),
  editedText: z.string().trim().max(100000).optional(),
  provider: z.enum(["MANUAL", "UNCONFIGURED_PROVIDER"]).default("MANUAL"),
  language: z.string().trim().min(2).max(20).default("en"),
});

// POST /api/consultations/sessions/[id]/transcript
// Records source and edited transcript text without structuring or claiming AI output.
export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const id = parseId((await params).id);
  const data = await parseBody(req, schema);
  const session = await prisma.consultationSession.findFirst({
    where: { id, doctorId: doctor.id },
    include: { consent: true, transcripts: { orderBy: { version: "desc" }, take: 1 } },
  });
  if (!session) throw notFound("Consultation session not found");
  if (!session.consent?.recording || session.consent.status !== "GRANTED") {
    throw badRequest("Recording consent is required before transcript capture");
  }
  if (session.status === "COMPLETED" || session.status === "CANCELLED") {
    throw conflict("A completed or cancelled session cannot receive a transcript");
  }

  const now = new Date();
  const transcript = await prisma.consultationTranscript.create({
    data: {
      sessionId: session.id,
      version: (session.transcripts[0]?.version ?? 0) + 1,
      status: "READY",
      provider: data.provider,
      language: data.language,
      originalText: data.originalText,
      editedText: data.editedText ?? null,
      startedAt: session.startedAt,
      stoppedAt: now,
    },
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: session.patientId,
    action: "CONSULTATION_TRANSCRIPT_SAVED",
    resourceType: "ConsultationTranscript",
    resourceId: transcript.id,
    details: { sessionId: session.id, version: transcript.version, provider: transcript.provider },
    req,
  });

  return NextResponse.json({ transcript }, { status: 201 });
});
