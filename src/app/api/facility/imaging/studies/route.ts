import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { writeAudit } from "@/lib/audit";
import { copyObject, deleteObject, inspectObject } from "@/lib/storage";
import { parseDicom, DicomError, type DicomInfo } from "@/lib/imaging/dicom";
import { hashObject, readObjectHead } from "@/lib/imaging/storage";
import { isStagingKeyFor } from "@/lib/imaging/service";
import { fileStudy } from "@/lib/imaging/filing";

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
  const study = await fileStudy({
    facilityId: access.facility.id,
    actorId: user.id,
    patient,
    orderingFacilityId: body.orderingFacilityId,
    encounterId: body.encounterId,
    acknowledgeMismatch: body.acknowledgeMismatch,
    source: "UPLOAD",
    files: parsed.map(({ key, info }) => ({
      info,
      // Promote the original byte-for-byte to its server-generated key and record its checksum.
      store: async (finalKey) => {
        const meta = await inspectObject(key);
        await copyObject(key, finalKey, meta.etag);
        return hashObject(finalKey);
      },
    })),
  });
  await Promise.all(body.stagingKeys.map((k) => deleteObject(k).catch(() => undefined)));
  await writeAudit({ userId: user.id, actorRole: user.role, action: "IMAGING_STUDY_FILED", resourceType: "DiagnosticStudy", resourceId: study.id, facilityId: access.facility.id, details: { instances: study.instances, patientMatch: study.patientMatch }, req });
  return NextResponse.json({ study }, { status: 201 });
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
