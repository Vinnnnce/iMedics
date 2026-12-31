import { conflict, badRequest } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { DicomInfo } from "./dicom";
import { instanceKey, matchPatient } from "./service";

export interface FilingFile {
  info: DicomInfo;
  /** Put the original bytes at `key` and report what was stored. */
  store: (key: string) => Promise<{ sha256: string; sizeBytes: number }>;
}

export interface FilingInput {
  facilityId: string;
  actorId: string;
  patient: { id: string; firstName: string; lastName: string; dateOfBirth: Date | null; gender: string | null };
  files: FilingFile[];
  source: "UPLOAD" | "PACS";
  endpointId?: string | null;
  orderingFacilityId?: string | null;
  encounterId?: string | null;
  /** Needed to file a study whose demographics disagree with the chart; it is then marked NEEDS_REVIEW. */
  acknowledgeMismatch: boolean;
}

/** Fail before any bytes move when this facility already holds the study. */
export async function assertNotFiled(facilityId: string, studyInstanceUid: string): Promise<void> {
  const existing = await prisma.diagnosticStudy.findUnique({
    where: { performingFacilityId_studyInstanceUid: { performingFacilityId: facilityId, studyInstanceUid } },
    select: { id: true },
  });
  if (existing) throw conflict("This study is already filed");
}

/** File one study against a chart, whether it was uploaded or fetched from a PACS. */
export async function fileStudy(input: FilingInput) {
  const first = input.files[0]?.info;
  if (!first) throw badRequest("The study has no images");
  if (input.files.some((f) => f.info.studyInstanceUid !== first.studyInstanceUid)) throw badRequest("All files must belong to the same study");

  // Every image is checked, so one stray image from another patient cannot slip in behind the first.
  const reasons = [...new Set(input.files.flatMap((f) => matchPatient(f.info, input.patient).reasons))];
  if (reasons.length && !input.acknowledgeMismatch) throw conflict(`Patient identity check failed: ${reasons.join("; ")}. Confirm to file it for review.`);
  await assertNotFiled(input.facilityId, first.studyInstanceUid);

  const stored: (Awaited<ReturnType<FilingFile["store"]>> & { info: DicomInfo; key: string })[] = [];
  for (const { info, store } of input.files) {
    const key = instanceKey(input.facilityId, info.studyInstanceUid, info.sopInstanceUid);
    stored.push({ info, key, ...(await store(key)) });
  }

  const patientMatch = reasons.length ? "NEEDS_REVIEW" : "VERIFIED";
  const study = await prisma.$transaction(async (tx) => {
    const created = await tx.diagnosticStudy.create({
      data: {
        patientId: input.patient.id, performingFacilityId: input.facilityId, orderingFacilityId: input.orderingFacilityId ?? null, encounterId: input.encounterId ?? null,
        endpointId: input.endpointId ?? null, studyInstanceUid: first.studyInstanceUid, accessionNumber: first.accessionNumber, modality: first.modality,
        bodyPart: first.bodyPart, description: first.studyDescription,
        studyDate: first.studyDate ? new Date(`${first.studyDate.slice(0, 4)}-${first.studyDate.slice(4, 6)}-${first.studyDate.slice(6, 8)}T00:00:00Z`) : null,
        source: input.source, fidelity: "ORIGINAL", patientMatch,
      },
    });
    const seriesIds = new Map<string, string>();
    for (const { info } of stored) {
      if (seriesIds.has(info.seriesInstanceUid)) continue;
      const series = await tx.diagnosticSeries.create({ data: { studyId: created.id, seriesInstanceUid: info.seriesInstanceUid, modality: info.modality, description: info.seriesDescription, seriesNumber: info.seriesNumber } });
      seriesIds.set(info.seriesInstanceUid, series.id);
    }
    // One insert for all images: one per image can outlast the transaction time limit on a large study.
    await tx.diagnosticInstance.createMany({
      data: stored.map(({ info, key, sizeBytes, sha256 }) => ({
        seriesId: seriesIds.get(info.seriesInstanceUid)!, sopInstanceUid: info.sopInstanceUid, instanceNumber: info.instanceNumber, frames: info.frames,
        rows: info.rows || null, columns: info.columns || null, transferSyntax: info.transferSyntax, mimeType: "application/dicom", storageKey: key, sizeBytes, sha256,
      })),
    });
    await tx.studyAccessLog.create({ data: { studyId: created.id, actorId: input.actorId, action: "CREATED", detail: `${stored.length} instance(s)` } });
    return created;
  });
  return { id: study.id, patientMatch, instances: stored.length, reviewReasons: reasons };
}
