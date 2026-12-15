import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { documentEvent } from "@/lib/his/audit";
import { buildDocumentView, documentInclude } from "@/lib/his/documents";
import { renderDocumentsPdf } from "@/lib/his/pdf";
import { loadSignatureImageBytes } from "@/lib/letterhead-signature";
import { visibleToPatient } from "@/lib/his/workflow";
import { DOWNLOAD_URL_TTL_SECONDS, presignDownload } from "@/lib/storage";
import { authorizeCaregiverItem } from "./service";

/**
 * Files a representative may open (blueprint FR-013): released documents as PDF and released, scanned-clean
 * images and reports. The same release conditions as the patient's own routes apply, plus the grant's scope,
 * expiry and revocation, re-checked on every request. Each open is recorded three ways: the document or
 * audit trail, the platform audit log, and the grant's own consent history.
 */
type Actor = { id: string; role: Role };

async function recordOpen(actor: Actor, grantId: string, patientId: string, kind: "document" | "media", itemId: string, req?: Request) {
  await prisma.caregiverGrantEvent.create({ data: { grantId, patientId, eventType: "VIEWED", actorUserId: actor.id, details: { kind, itemId } } });
  await writeAudit({
    userId: actor.id, actorRole: actor.role, patientId, action: kind === "document" ? "CAREGIVER_DOCUMENT_OPENED" : "CAREGIVER_MEDIA_OPENED",
    resourceType: kind === "document" ? "ClinicalDocument" : "MedicalMedia", resourceId: itemId, details: { grantId }, req,
  });
}

export async function caregiverDocumentPdf(actor: Actor, patientId: string, documentId: string, req?: Request) {
  const { grant } = await authorizeCaregiverItem(actor, patientId, "document", documentId);
  const doc = await prisma.clinicalDocument.findFirst({ where: { id: documentId, patientId }, include: documentInclude });
  if (!doc || !visibleToPatient(doc)) throw notFound("Document not found");
  const view = await buildDocumentView(doc);
  const signatureImages: Record<string, Uint8Array> = {};
  const loaded = await loadSignatureImageBytes(view.facility.signatureImageKey);
  if (loaded && view.facility.signatureImageKey) signatureImages[view.facility.signatureImageKey] = loaded;
  const bytes = await renderDocumentsPdf([view], { signatureImages });
  // The document's own event ledger shows that a representative, not the patient, downloaded it.
  await prisma.$transaction((tx) => documentEvent(tx, doc.id, "REPRESENTATIVE_DOWNLOADED", actor.id, `Authorised representative (grant ${grant.id})`));
  await recordOpen(actor, grant.id, patientId, "document", doc.id, req);
  return { bytes, filename: `${doc.documentNumber}.pdf` };
}

export async function caregiverMediaLink(actor: Actor, patientId: string, mediaId: string, req?: Request) {
  const { grant } = await authorizeCaregiverItem(actor, patientId, "media", mediaId);
  const media = await prisma.medicalMedia.findFirst({
    where: { id: mediaId, patientId, deletedAt: null, releasedToPatientAt: { not: null }, reportStatus: { in: ["VERIFIED", "AMENDED"] }, scanStatus: "CLEAN" },
  });
  if (!media) throw notFound("File not found");
  const url = await presignDownload(media.storageKey, media.fileName);
  await recordOpen(actor, grant.id, patientId, "media", media.id, req);
  return { url, expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS };
}
