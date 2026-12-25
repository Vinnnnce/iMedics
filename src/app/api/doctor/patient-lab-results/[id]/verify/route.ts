import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { findAccessiblePatient, getVerifiedDoctorProfile } from "@/lib/access";
import { conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { queueNotification } from "@/lib/notifications/service";

const schema = z.object({
  reason: z.string().trim().max(1000).optional(),
});

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  await getVerifiedDoctorProfile(user);
  const id = parseId((await params).id);
  const data = await parseBody(req, schema);
  const result = await prisma.labResult.findUnique({
    where: { id },
    select: {
      id: true,
      patientId: true,
      status: true,
      uploadedById: true,
      uploadedBy: { select: { role: true } },
      patient: { select: { userId: true } },
    },
  });
  if (!result) throw notFound("Laboratory result not found");
  if (result.uploadedBy?.role !== "PATIENT" || !result.uploadedById) {
    throw conflict("Only patient-submitted laboratory results can be verified from this workflow");
  }
  await findAccessiblePatient(user, result.patientId, { write: true });
  if (result.status !== "PENDING") throw conflict("This laboratory result is no longer awaiting verification");

  const updated = await prisma.labResult.updateMany({
    where: { id, status: "PENDING" },
    data: {
      status: "VERIFIED",
      verifiedById: user.id,
      verifiedAt: new Date(),
    },
  });
  if (updated.count !== 1) throw conflict("This laboratory result was just updated");

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: result.patientId,
    action: "PATIENT_LAB_RESULT_VERIFIED",
    resourceType: "LabResult",
    resourceId: id,
    details: data.reason ? { reason: data.reason } : undefined,
    req,
  });

  await queueNotification(result.patient.userId, {
    kind: "RESULTS_AVAILABLE",
    analysisId: id,
  });

  return NextResponse.json({ verified: true });
});
