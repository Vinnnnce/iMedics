import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { completeJson, AiUnavailableError } from "@/lib/ai/llm";
import { logAiUsage } from "@/lib/ai/audit";
import { SOAP_SYSTEM_PROMPT, soapDraftSchema } from "@/lib/clinical-documentation";
import { writeAudit } from "@/lib/audit";

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const id = parseId((await params).id);
  const session = await prisma.consultationSession.findFirst({
    where: { id, doctorId: doctor.id },
    include: {
      consent: true,
      transcripts: { orderBy: { version: "desc" }, take: 1 },
    },
  });
  if (!session) throw notFound("Consultation session not found");
  if (!session.consent?.aiProcessing || session.consent.status !== "GRANTED") {
    throw badRequest("Approved AI-processing consent is required");
  }
  if (session.status === "COMPLETED" || session.status === "CANCELLED") {
    throw conflict("A completed or cancelled session cannot create a new AI draft");
  }
  const transcript = session.transcripts[0];
  if (!transcript) throw badRequest("Save a transcript before generating a SOAP draft");

  const sourceText = transcript.editedText ?? transcript.originalText;
  let soap;
  try {
    soap = await completeJson({
      system: SOAP_SYSTEM_PROMPT,
      user: `Create a SOAP draft from this transcript. Use blank strings for undocumented sections.\n\nTranscript:\n${sourceText}`,
      schema: soapDraftSchema,
      feature: "CLINICAL_DOCUMENTATION",
      maxTokens: 3000,
    });
  } catch (error) {
    await logAiUsage({
      userId: user.id,
      feature: "CLINICAL_DOCUMENTATION",
      status: "ERROR",
      patientId: session.patientId,
      inputRefs: [session.id, transcript.id],
    });
    if (error instanceof AiUnavailableError) throw badRequest(error.message);
    throw error;
  }

  const draftReport = {
    status: "draft",
    requiresClinicianReview: true,
    subjective: soap.subjective,
    objective: soap.objective,
    assessment: soap.assessment,
    plan: soap.plan,
    missingInformation: soap.missingInformation,
    contradictoryInformation: soap.contradictoryInformation,
  };

  const updated = await prisma.$transaction(async (tx) => {
    const latest = await tx.consultationSessionDraftRevision.findFirst({
      where: { sessionId: id },
      orderBy: { revision: "desc" },
      select: { revision: true },
    });
    await tx.consultationSessionDraftRevision.create({
      data: {
        sessionId: id,
        revision: (latest?.revision ?? 0) + 1,
        soapDraft: soap as unknown as Prisma.InputJsonValue,
        draftReport: draftReport as unknown as Prisma.InputJsonValue,
        editedById: user.id,
      },
    });
    return tx.consultationSession.update({
      where: { id },
      data: {
        soapDraft: soap as unknown as Prisma.InputJsonValue,
        draftReport: draftReport as unknown as Prisma.InputJsonValue,
      },
    });
  });

  await logAiUsage({
    userId: user.id,
    feature: "CLINICAL_DOCUMENTATION",
    status: "COMPLETED",
    patientId: session.patientId,
    inputRefs: [session.id, transcript.id],
  });
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: session.patientId,
    action: "CONSULTATION_SOAP_DRAFT_GENERATED",
    resourceType: "ConsultationSession",
    resourceId: session.id,
    details: { transcriptId: transcript.id, modelOutput: "draft-only" },
    req,
  });

  return NextResponse.json({ draft: soap, sessionId: updated.id });
});
