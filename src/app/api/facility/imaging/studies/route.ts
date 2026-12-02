import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { writeAudit } from "@/lib/audit";
import { copyObject, deleteObject, inspectObject } from "@/lib/storage";
import { parseDicom, DicomError, type DicomInfo } from "@/lib/imaging/dicom";
import { hashObject, readObjectHead } from "@/lib/imaging/storage";
import { instanceKey, isStagingKeyFor, matchPatient } from "@/lib/imaging/service";

const registerSchema = z.object({
  patientId: z.string().uuid(),
  stagingKeys: z.array(z.string().max(200)).min(1).max(500),
  orderingFacilityId: z.string().uuid().nullish(),
  encounterId: z.string().uuid().nullish(),
  /** Needed to file a study whose demographics disagree with the chart; it is then marked NEEDS_REVIEW. */
  acknowledgeMismatch: z.boolean().default(false),
});

// POST /api/facility/imaging/studies — register uploaded DICOM instances as one study. Original bytes are promoted unchanged.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "UPLOAD_MEDIA", req);
  const body = await parseBody(req, registerSchema);
  for (const key of body.stagingKeys) if (!isStagingKeyFor(key, access.facility.id)) throw badRequest("Unknown upload reference");

  const patient = await prisma.patient.findFirst({ where: { id: body.patientId, deletedAt: null }, select: { id: true, firstName: true, lastName: true, dateOfBirth: true, gender: true } });
  if (!patient) throw notFound("Patient not found");

  const parsed: { key: string; info: DicomInfo }[] = [];
  for (const key of body.stagingKeys) {
    await inspectObject(key); // 400 if never uploaded
    try { parsed.push({ key, info: parseDicom(await readObjectHead(key)) }); }
    catch (e) { throw badRequest(e instanceof DicomError ? `Not a valid DICOM file: ${e.message}` : "Could not read the DICOM file"); }
  }
  const studyUid = parsed[0].info.studyInstanceUid;
  if (parsed.some((p) => p.info.studyInstanceUid !== studyUid)) throw badRequest("All files in one upload must belong to the same study");

  const match = matchPatient(parsed[0].info, patient);
  if (match.result === "NEEDS_REVIEW" && !body.acknowledgeMismatch) throw conflict(`Patient identity check failed: ${match.reasons.join("; ")}. Confirm to file it for review.`);
  if (await prisma.diagnosticStudy.findUnique({ where: { performingFacilityId_studyInstanceUid: { performingFacilityId: access.facility.id, studyInstanceUid: studyUid } }, select: { id: true } })) throw conflict("This study is already filed");

  // Promote each original byte-for-byte to its server-generated key and record its checksum.
  const stored: { info: DicomInfo; key: string; sha256: string; sizeBytes: number }[] = [];
  for (const { key, info } of parsed) {
    const finalKey = instanceKey(access.facility.id, studyUid, info.sopInstanceUid);
    const meta = await inspectObject(key);
    await copyObject(key, finalKey, meta.etag);
    stored.push({ info, key: finalKey, ...(await hashObject(finalKey)) });
  }
  const first = parsed[0].info;
  const study = await prisma.$transaction(async (tx) => {
    const created = await tx.diagnosticStudy.create({
      data: {
        patientId: patient.id, performingFacilityId: access.facility.id, orderingFacilityId: body.orderingFacilityId ?? null, encounterId: body.encounterId ?? null,
        studyInstanceUid: studyUid, accessionNumber: first.accessionNumber, modality: first.modality, bodyPart: first.bodyPart, description: first.studyDescription,
        studyDate: first.studyDate ? new Date(`${first.studyDate.slice(0, 4)}-${first.studyDate.slice(4, 6)}-${first.studyDate.slice(6, 8)}T00:00:00Z`) : null,
        source: "UPLOAD", fidelity: "ORIGINAL", patientMatch: match.result === "VERIFIED" ? "VERIFIED" : "NEEDS_REVIEW",
      },
    });
    const seriesIds = new Map<string, string>();
    for (const s of stored) {
      let seriesId = seriesIds.get(s.info.seriesInstanceUid);
      if (!seriesId) {
        seriesId = (await tx.diagnosticSeries.create({ data: { studyId: created.id, seriesInstanceUid: s.info.seriesInstanceUid, modality: s.info.modality, description: s.info.seriesDescription, seriesNumber: s.info.seriesNumber } })).id;
        seriesIds.set(s.info.seriesInstanceUid, seriesId);
      }
      await tx.diagnosticInstance.create({
        data: {
          seriesId, sopInstanceUid: s.info.sopInstanceUid, instanceNumber: s.info.instanceNumber, frames: s.info.frames, rows: s.info.rows || null, columns: s.info.columns || null,
          transferSyntax: s.info.transferSyntax, mimeType: "application/dicom", storageKey: s.key, sizeBytes: s.sizeBytes, sha256: s.sha256,
        },
      });
    }
    await tx.studyAccessLog.create({ data: { studyId: created.id, actorId: user.id, action: "CREATED", detail: `${stored.length} instance(s)` } });
    return created;
  });
  await Promise.all(body.stagingKeys.map((k) => deleteObject(k).catch(() => undefined)));
  await writeAudit({ userId: user.id, actorRole: user.role, action: "IMAGING_STUDY_FILED", resourceType: "DiagnosticStudy", resourceId: study.id, facilityId: access.facility.id, details: { instances: stored.length, patientMatch: study.patientMatch }, req });
  return NextResponse.json({ study: { id: study.id, patientMatch: study.patientMatch, instances: stored.length, reviewReasons: match.reasons } }, { status: 201 });
});

const listSchema = z.object({ patientId: z.string().uuid().optional(), modality: z.string().trim().max(16).optional() });

// GET /api/facility/imaging/studies?patientId= — studies this facility performed or ordered.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "VIEW_PATIENT_DOCUMENTS", req);
  const { patientId, modality } = parseQuery(req, listSchema);
  const studies = await prisma.diagnosticStudy.findMany({
    where: { OR: [{ performingFacilityId: access.facility.id }, { orderingFacilityId: access.facility.id }], ...(patientId ? { patientId } : {}), ...(modality ? { modality } : {}) },
    orderBy: { studyDate: { sort: "desc", nulls: "last" } }, take: 100,
    select: { id: true, modality: true, bodyPart: true, description: true, studyDate: true, accessionNumber: true, patientMatch: true, source: true, patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true } }, series: { select: { _count: { select: { instances: true } } } } },
  });
  return NextResponse.json({ studies });
});
