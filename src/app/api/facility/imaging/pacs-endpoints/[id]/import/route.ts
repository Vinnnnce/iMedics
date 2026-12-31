import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, parseId, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { DicomError, parseDicom } from "@/lib/imaging/dicom";
import { assertNotFiled, fileStudy, type FilingFile } from "@/lib/imaging/filing";
import { isUid, listInstances, MAX_IMPORT_BYTES, PacsError, retrieveInstance } from "@/lib/imaging/wado";
import { pacsImportEnabled } from "@/lib/imaging/features";
import { prisma } from "@/lib/prisma";
import { copyObject, deleteObject, inspectObject, writeObject } from "@/lib/storage";

export const maxDuration = 300;

const schema = z.object({
  studyInstanceUid: z.string().refine(isUid, "Invalid study identifier"),
  caseNumber: z.string().trim().min(3).max(64),
  dateOfBirth: z.iso.date(),
  acknowledgeMismatch: z.boolean().default(false),
});

// POST /api/facility/imaging/pacs-endpoints/[id]/import — copy one study from the PACS onto a patient's chart.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  if (!pacsImportEnabled()) throw notFound("Not found");
  const access = await requireFacilityAccess(user, "UPLOAD_MEDIA", req);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);

  const endpoint = await prisma.pacsEndpoint.findFirst({ where: { id, facilityId: access.facility.id, active: true } });
  if (!endpoint) throw notFound("PACS endpoint not found");
  // Two identifiers, so a mistyped case number cannot put images on a stranger's chart.
  const patient = await prisma.patient.findFirst({
    where: { caseNumber: body.caseNumber, dateOfBirth: new Date(`${body.dateOfBirth}T00:00:00Z`), deletedAt: null },
    select: { id: true, firstName: true, lastName: true, dateOfBirth: true, gender: true },
  });
  if (!patient) throw notFound("No patient matches that case number and date of birth");
  await assertNotFiled(access.facility.id, body.studyInstanceUid);

  // Images are held in temporary objects until every one has passed the identity check.
  const staged: string[] = [];
  try {
    const files: FilingFile[] = [];
    let total = 0;
    for (const ref of await listInstances(endpoint, body.studyInstanceUid)) {
      const bytes = await retrieveInstance(endpoint, body.studyInstanceUid, ref);
      total += bytes.byteLength;
      if (total > MAX_IMPORT_BYTES) throw new PacsError("This study is too large to import");
      const info = parseDicom(bytes.subarray(0, 1_048_576));
      if (info.studyInstanceUid !== body.studyInstanceUid) throw new PacsError("The PACS sent an image from a different study");

      const temporary = `imaging-staging/${access.facility.id}/${crypto.randomUUID()}`;
      await writeObject(temporary, bytes, "application/dicom");
      staged.push(temporary);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const sizeBytes = bytes.byteLength;
      files.push({
        info,
        store: async (key) => {
          const meta = await inspectObject(temporary);
          await copyObject(temporary, key, meta.etag);
          return { sha256, sizeBytes };
        },
      });
    }
    const study = await fileStudy({ facilityId: access.facility.id, actorId: user.id, patient, files, source: "PACS", endpointId: endpoint.id, acknowledgeMismatch: body.acknowledgeMismatch });
    await writeAudit({ userId: user.id, actorRole: user.role, patientId: patient.id, facilityId: access.facility.id, action: "PACS_STUDY_IMPORTED", resourceType: "DiagnosticStudy", resourceId: study.id, details: { endpointId: endpoint.id, instances: study.instances, patientMatch: study.patientMatch }, req });
    return NextResponse.json({ study }, { status: 201 });
  } catch (error) {
    if (error instanceof PacsError) throw badRequest(error.message);
    if (error instanceof DicomError) throw badRequest(`The PACS sent an unreadable image: ${error.message}`);
    throw error;
  } finally {
    await Promise.all(staged.map((key) => deleteObject(key).catch(() => undefined)));
  }
}, { rateLimit: { scope: "pacs-import", limit: 20, windowSeconds: 60 * 60 } });
