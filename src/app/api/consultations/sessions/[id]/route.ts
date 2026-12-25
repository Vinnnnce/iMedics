import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { conflict, notFound } from "@/lib/errors";
import { canTransitionConsultationSession } from "@/lib/consultation-session";
import { writeAudit } from "@/lib/audit";

const patchSchema = z.object({
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"]),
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
  if (!canTransitionConsultationSession(current.status, data.status)) {
    throw conflict(`A ${current.status.toLowerCase().replace(/_/g, " ")} session cannot become ${data.status.toLowerCase().replace(/_/g, " ")}`);
  }

  const now = new Date();
  const session = await prisma.consultationSession.update({
    where: { id },
    data: {
      status: data.status,
      ...(data.status === "ACTIVE" ? { pausedAt: null } : {}),
      ...(data.status === "PAUSED" ? { pausedAt: now } : {}),
      ...(data.status === "COMPLETED" || data.status === "CANCELLED" ? { endedAt: now } : {}),
      ...(data.soapDraft ? { soapDraft: data.soapDraft as Prisma.InputJsonValue } : {}),
      ...(data.draftReport ? { draftReport: data.draftReport as Prisma.InputJsonValue } : {}),
    },
    include: { consent: true, transcripts: { orderBy: { version: "asc" } } },
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: current.patientId,
    action: `CONSULTATION_SESSION_${data.status}`,
    resourceType: "ConsultationSession",
    resourceId: id,
    req,
  });
  return NextResponse.json({ session });
});
