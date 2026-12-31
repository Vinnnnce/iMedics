import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { presignView } from "@/lib/storage";
import { requirePendingPatientResult } from "@/lib/documents/patient-result-access";

export const GET = withAuth<{ id: string; fileId: string }>(["DOCTOR"], async (req, { user, params }) => {
  const { id, fileId } = await params;
  const result = await requirePendingPatientResult(user, parseId(id));
  const file = result.files.find((f) => f.id === parseId(fileId));
  if (!file) throw notFound("File not found");
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: result.patientId, action: "PATIENT_LAB_FILE_VIEWED", resourceType: "LabResult", resourceId: result.id, details: { fileId: file.id }, req });
  return NextResponse.json({ url: await presignView(file.storageKey, file.fileName) });
});
