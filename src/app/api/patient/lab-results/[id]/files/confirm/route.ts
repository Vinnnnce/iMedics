import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { confirmUploadSchema, safeFileName, verifyUpload } from "@/lib/uploads";
import { writeAudit } from "@/lib/audit";

export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const resultId = parseId((await params).id);
  const { key, fileName, mimeType } = await parseBody(req, confirmUploadSchema);
  if (!key.startsWith(`patient-lab-results/${resultId}/`)) throw badRequest("Invalid upload key");

  const result = await prisma.labResult.findFirst({
    where: {
      id: resultId,
      patient: { userId: user.id, deletedAt: null },
      uploadedById: user.id,
    },
    select: { id: true, patientId: true },
  });
  if (!result) throw notFound("Lab result not found");

  const { sizeBytes } = await verifyUpload(key, mimeType);
  const file = await prisma.labResultFile.create({
    data: { resultId, storageKey: key, fileName: safeFileName(fileName), mimeType, sizeBytes },
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: result.patientId,
    action: "PATIENT_LAB_FILE_ATTACHED",
    resourceType: "LabResult",
    resourceId: resultId,
    details: { fileId: file.id },
    req,
  });
  return NextResponse.json({ file }, { status: 201 });
});
