import { randomUUID } from "node:crypto";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findAccessiblePatient, patientScope } from "@/lib/access";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { copyObject, deleteObject, inspectObject, readObjectStart } from "@/lib/storage";
import { DicomError, parseDicom, type DicomInfo } from "./dicom";
import { matchPatient } from "./service";
import { DICOM_MIME, MAX_STUDY_FILE_BYTES } from "./study-limits";

const HEADER_BYTES = 512 * 1024;
const BATCH = 8;

export const stagingPrefix = (patientId: string) => `patient-imaging-staging/${patientId}/`;
export const newStagingKey = (patientId: string) => `${stagingPrefix(patientId)}${randomUUID()}`;

/** The patient's own chart, or one this doctor may read (or write, for uploads). */
export async function resolvePatientId(user: User, patientId: string | undefined, write: boolean) {
  if (user.role === "PATIENT") {
    const own = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
    if (!own) throw badRequest("Complete patient registration first");
    return own.id;
  }
  if (!patientId) throw badRequest("Choose a patient");
  await findAccessiblePatient(user, patientId, { write });
  return patientId;
}

export async function listStudies(user: User) {
  const patients = await prisma.patient.findMany({
    where: (await patientScope(user)).where,
    select: { id: true, firstName: true, lastName: true },
    take: 500,
  });
  const studies = await prisma.patientStudy.findMany({
    where: { patientId: { in: patients.map((p) => p.id) } },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { _count: { select: { images: true } } },
  });
  const names = new Map(patients.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));
  return { patients: patients.map((p) => ({ id: p.id, name: names.get(p.id)! })), studies: studies.map((s) => ({ ...s, patientName: names.get(s.patientId)! })) };
}

async function readHeader(key: string): Promise<{ info: DicomInfo; sizeBytes: number; etag: string | undefined }> {
  const { sizeBytes, etag } = await inspectObject(key);
  if (sizeBytes > MAX_STUDY_FILE_BYTES) throw badRequest("A file is larger than the 100 MB limit");
  try {
    return { info: parseDicom(await readObjectStart(key, HEADER_BYTES)), sizeBytes, etag };
  } catch (error) {
    if (error instanceof DicomError) throw badRequest(`One file is not a usable DICOM image: ${error.message}`);
    throw error;
  }
}

export async function registerStudy(user: User, patientId: string, title: string, keys: string[]) {
  if (keys.some((key) => !key.startsWith(stagingPrefix(patientId)))) throw badRequest("Invalid upload key");
  const patient = await prisma.patient.findUniqueOrThrow({ where: { id: patientId }, select: { firstName: true, lastName: true, dateOfBirth: true, gender: true } });

  const files: (Awaited<ReturnType<typeof readHeader>> & { key: string })[] = [];
  for (let i = 0; i < keys.length; i += BATCH) {
    files.push(...(await Promise.all(keys.slice(i, i + BATCH).map(async (key) => ({ key, ...(await readHeader(key)) })))));
  }
  const first = files[0].info;
  if (files.some((f) => f.info.studyInstanceUid !== first.studyInstanceUid)) throw badRequest("Upload one study at a time: these files belong to different studies");
  const existing = await prisma.patientStudy.findUnique({ where: { patientId_studyUid: { patientId, studyUid: first.studyInstanceUid } } });
  if (existing) throw conflict("This study has already been uploaded");

  const warnings = [...new Set(files.flatMap((f) => matchPatient(f.info, patient).reasons))];
  const studyId = randomUUID();
  const unique = [...new Map(files.map((f) => [f.info.sopInstanceUid, f])).values()];
  const images = [];
  // The browser-writable staging copy is never what gets viewed.
  for (const file of unique) {
    const storageKey = `patient-imaging/${patientId}/${studyId}/${randomUUID()}`;
    await copyObject(file.key, storageKey, file.etag, DICOM_MIME);
    images.push({ storageKey, seriesNumber: file.info.seriesNumber ?? 0, instanceNumber: file.info.instanceNumber ?? 0, frames: file.info.frames, sizeBytes: file.sizeBytes });
  }
  const study = await prisma.patientStudy.create({
    data: { id: studyId, patientId, uploadedById: user.id, title, studyUid: first.studyInstanceUid, modality: first.modality, studyDate: first.studyDate, warnings, images: { create: images } },
  });
  await Promise.all(keys.map(deleteObject));
  return study;
}

export async function getStudy(user: User, id: string) {
  const study = await prisma.patientStudy.findUnique({
    where: { id },
    include: { images: { orderBy: [{ seriesNumber: "asc" }, { instanceNumber: "asc" }] } },
  });
  if (!study) throw notFound("Study not found");
  // Throws for a study outside the caller's reach.
  if (user.role === "PATIENT") {
    if ((await resolvePatientId(user, undefined, false)) !== study.patientId) throw notFound("Study not found");
  } else await findAccessiblePatient(user, study.patientId);
  return study;
}
