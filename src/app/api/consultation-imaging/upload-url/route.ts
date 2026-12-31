import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody } from "@/lib/api";
import { presignUpload } from "@/lib/storage";
import { newStagingKey, resolvePatientId } from "@/lib/imaging/patient-studies";
import { DICOM_MIME, MAX_STUDY_FILE_BYTES } from "@/lib/imaging/study-limits";

const schema = z.object({ patientId: z.string().uuid().optional(), sizeBytes: z.number().int().min(1).max(MAX_STUDY_FILE_BYTES) });

export const POST = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  const data = await parseBody(req, schema);
  const key = newStagingKey(await resolvePatientId(user, data.patientId, true));
  return NextResponse.json({ key, uploadUrl: await presignUpload(key, DICOM_MIME, data.sizeBytes) });
}, { rateLimit: { scope: "study-upload", limit: 900, windowSeconds: 60 * 60 } });
