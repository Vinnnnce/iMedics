import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { conflict, notFound } from "@/lib/errors";
import { canTransitionConsultationSession } from "@/lib/consultation-session";
import { writeAudit } from "@/lib/audit";
import { deleteSessionAudio } from "@/lib/calls/recording";
import { safeErrorMetadata } from "@/lib/safe-error";

const patchSchema = z.object({
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"]).optional(),
  soapDraft: z.record(z.string(), z.unknown()).optional(),
  draftReport: z.record(z.string(), z.unknown()).optional(),
});

export const GET = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const id = parseId((await params).id);
  const session = await prisma.consultationSession.findFirst({
    where: { id, doctorId: doctor.id },
    include: { consent: true, transcripts: { orderBy: { version: "asc" } } },
  });
  if (!session) throw notFound("Consultation session not found");

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: session.patientId,
    action: "CONSULTATION_SESSION_VIEWED",
    resourceType: "ConsultationSession",
    resourceId: id,
    req,
  });
  return NextResponse.json({ session });
});

export const PATCH = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const id = parseId((await params).id);
  const data = await parseBody(req, patchSchema);
  const current = await prisma.consultationSession.findFirst({
    where: { id, doctorId: doctor.id },
  });
  if (!current) throw notFound("Consultation session not found");
  if (data.status && !canTransitionConsultationSession(current.status, data.status)) {
    throw conflict(`A ${current.status.toLowerCase().replace(/_/g, " ")} session cannot become ${data.status.toLowerCase().replace(/_/g, " ")}`);
  }
  if (current.status === "COMPLETED" || current.status === "CANCELLED") {
    throw conflict("A completed or cancelled session cannot be edited");
  }

  const now = new Date();
  const soapDraft = data.soapDraft ?? (current.soapDraft as Prisma.JsonObject);
  const draftReport = data.draftReport ?? (current.draftReport as Prisma.JsonObject);
  const session = await prisma.$transaction(async (tx) => {
    const updated = await tx.consultationSession.update({
      where: { id },
      data: {
        ...(data.status ? { status: data.status } : {}),
        ...(data.status === "ACTIVE" ? { pausedAt: null } : {}),
        ...(data.status === "PAUSED" ? { pausedAt: now } : {}),
        ...(data.status === "COMPLETED" || data.status === "CANCELLED" ? { endedAt: now } : {}),
        ...(data.soapDraft ? { soapDraft: data.soapDraft as Prisma.InputJsonValue } : {}),
        ...(data.draftReport ? { draftReport: data.draftReport as Prisma.InputJsonValue } : {}),
      },
      include: { consent: true, transcripts: { orderBy: { version: "asc" } } },
    });
    if (data.soapDraft || data.draftReport) {
      const latest = await tx.consultationSessionDraftRevision.findFirst({
        where: { sessionId: id },
        orderBy: { revision: "desc" },
        select: { revision: true },
      });
      await tx.consultationSessionDraftRevision.create({
        data: {
          sessionId: id,
          revision: (latest?.revision ?? 0) + 1,
          soapDraft: soapDraft as Prisma.InputJsonValue,
          draftReport: draftReport as Prisma.InputJsonValue,
          editedById: user.id,
        },
      });
    }
    return updated;
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: current.patientId,
    action: data.status ? `CONSULTATION_SESSION_${data.status}` : "CONSULTATION_SESSION_DRAFT_AUTOSAVED",
    resourceType: "ConsultationSession",
    resourceId: id,
    req,
  });
  // Retention: audio is only needed until the note is signed or abandoned.
  if ((data.status === "COMPLETED" || data.status === "CANCELLED") && current.appointmentId) {
    const call = await prisma.callSession.findUnique({ where: { appointmentId: current.appointmentId } });
    if (call?.roomSids.length) {
      await deleteSessionAudio(call).catch((error) => console.error("Call audio deletion failed", safeErrorMetadata(error)));
    }
  }
  return NextResponse.json({ session });
});
