import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { revokeGrant } from "@/lib/caregiver/service";

const bodySchema = z.object({ reason: z.string().trim().max(300).optional() });

// POST /api/patient/caregivers/[id]/revoke — end someone's access now. Takes effect on their next request.
export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const { reason } = await parseBody(req, bodySchema);
  const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (!patient) throw notFound("Patient record not found");
  const grant = await revokeGrant(patient, user.id, id, reason);
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: patient.id, action: "CAREGIVER_REVOKED", resourceType: "CaregiverGrant", resourceId: id, req });
  return NextResponse.json({ grant });
});
