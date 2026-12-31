import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findAccessiblePatient, getVerifiedDoctorProfile } from "@/lib/access";
import { conflict, notFound } from "@/lib/errors";

/** A patient-submitted result still awaiting verification, for a doctor who may write to that patient. */
export async function requirePendingPatientResult(user: User, id: string) {
  await getVerifiedDoctorProfile(user);
  const result = await prisma.labResult.findUnique({
    where: { id },
    include: { files: true, uploadedBy: { select: { role: true } }, patient: { select: { userId: true } } },
  });
  if (!result) throw notFound("Laboratory result not found");
  if (result.uploadedBy?.role !== "PATIENT") throw conflict("Only patient-submitted laboratory results can be verified from this workflow");
  await findAccessiblePatient(user, result.patientId, { write: true });
  if (result.status !== "PENDING") throw conflict("This laboratory result is no longer awaiting verification");
  return result;
}
