import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { findAccessiblePatient } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";

// POST /api/patient/documents/[id]/verify — a clinician with a current care relationship confirms they have
// reviewed a patient-supplied file. Until then it is shown everywhere as "not yet verified". Verification is final.
export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const doc = await prisma.patientDocument.findFirst({ where: { id, deletedAt: null }, select: { id: true, patientId: true, source: true, verifiedAt: true } });
  if (!doc) throw notFound("Document not found");
  await findAccessiblePatient(user, doc.patientId, { write: true }); // only a doctor currently caring for this patient
  if (doc.source !== "PATIENT_SUPPLIED") throw conflict("Only a patient-supplied file needs verifying");
  if (doc.verifiedAt) throw conflict("This file has already been verified");
  const updated = await prisma.patientDocument.updateMany({ where: { id, verifiedAt: null }, data: { verifiedById: user.id, verifiedAt: new Date() } });
  if (updated.count !== 1) throw conflict("This file has already been verified");
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: doc.patientId, action: "PATIENT_DOCUMENT_VERIFIED", resourceType: "PatientDocument", resourceId: id, req });
  return NextResponse.json({ verified: true });
});
