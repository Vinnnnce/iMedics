import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const id = parseId((await params).id);
  const session = await prisma.consultationSession.findFirst({
    where: { id, doctorId: doctor.id },
    include: { transcripts: { orderBy: { version: "desc" }, take: 1 } },
  });
  if (!session) throw notFound("Consultation session not found");
  if (session.consultationId) {
    return NextResponse.json({ consultationId: session.consultationId, existing: true });
  }

  const draft = session.draftReport as Prisma.JsonObject;
  const soap = session.soapDraft as Prisma.JsonObject;
  const source = {
    subjective: typeof draft.subjective === "string" ? draft.subjective : typeof soap.subjective === "string" ? soap.subjective : "",
    objective: typeof draft.objective === "string" ? draft.objective : typeof soap.objective === "string" ? soap.objective : "",
    assessment: typeof draft.assessment === "string" ? draft.assessment : typeof soap.assessment === "string" ? soap.assessment : "",
    plan: typeof draft.plan === "string" ? draft.plan : typeof soap.plan === "string" ? soap.plan : "",
  };
  const reviewed = typeof draft.sourceNotice === "string" && draft.sourceNotice.includes("reviewed");
  if (!reviewed) throw badRequest("Review and save the SOAP draft before creating a consultation report");
  if (!source.subjective && !source.objective && !source.assessment && !source.plan) {
    throw badRequest("Add at least one SOAP field before creating a consultation report");
  }

  const consultation = await prisma.$transaction(async (tx) => {
    const created = await tx.consultation.create({
      data: {
        patientId: session.patientId,
        doctorId: doctor.id,
        appointmentId: session.appointmentId,
        chiefComplaint: source.subjective || null,
        historyPresentIllness: source.subjective || null,
        examination: source.objective || null,
        differentialDiagnosis: source.assessment || null,
        treatmentPlan: source.plan || null,
        notes: "Created from an AI-assisted SOAP session draft. Clinician review is required.",
        status: "DRAFT",
        revision: 1,
      },
      select: { id: true, status: true, createdAt: true },
    });
    await tx.consultationSession.update({
      where: { id },
      data: { consultationId: created.id },
    });
    return created;
  }).catch((error) => {
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      throw conflict("A consultation report is already linked to this session");
    }
    throw error;
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: session.patientId,
    action: "CONSULTATION_DRAFT_CREATED_FROM_SESSION",
    resourceType: "Consultation",
    resourceId: consultation.id,
    details: { sessionId: session.id, appointmentId: session.appointmentId },
    req,
  });

  return NextResponse.json({ consultationId: consultation.id, existing: false }, { status: 201 });
});
