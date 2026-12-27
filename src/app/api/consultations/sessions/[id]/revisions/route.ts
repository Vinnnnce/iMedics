import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

export const GET = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const id = parseId((await params).id);
  const session = await prisma.consultationSession.findFirst({
    where: { id, doctorId: doctor.id },
    select: { id: true, patientId: true, draftRevisions: { orderBy: { revision: "desc" }, take: 100 } },
  });
  if (!session) throw notFound("Consultation session not found");

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: session.patientId,
    action: "CONSULTATION_SESSION_DRAFT_REVISIONS_VIEWED",
    resourceType: "ConsultationSession",
    resourceId: id,
    req,
  });
  return NextResponse.json({ revisions: session.draftRevisions });
});
