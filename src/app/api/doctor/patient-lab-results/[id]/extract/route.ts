import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { logAiUsage } from "@/lib/ai/audit";
import { conflict, notFound } from "@/lib/errors";
import { readObject } from "@/lib/storage";
import { extractReport } from "@/lib/documents/extraction";
import { requirePendingPatientResult } from "@/lib/documents/patient-result-access";

export const maxDuration = 120;

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const { fileId } = await parseBody(req, z.object({ fileId: z.string().uuid() }));
  const result = await requirePendingPatientResult(user, parseId((await params).id));
  if (!result.aiConsentAt) throw conflict("The patient did not allow AI to read this report");
  const file = result.files.find((f) => f.id === fileId);
  if (!file) throw notFound("File not found");

  const report = await extractReport(await readObject(file.storageKey), file.mimeType);
  await logAiUsage({ userId: user.id, feature: "LAB_INTERPRETATION", status: "COMPLETED", patientId: result.patientId, inputRefs: [result.id] });
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: result.patientId, action: "PATIENT_LAB_FILE_EXTRACTED", resourceType: "LabResult", resourceId: result.id, details: { fileId, values: report.values.length }, req });
  return NextResponse.json({ report });
}, { rateLimit: { scope: "report-extract", limit: 30, windowSeconds: 60 * 60 } });
