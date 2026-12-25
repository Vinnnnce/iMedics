import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { notFound, conflict } from "@/lib/errors";
import { presignUpload, UPLOAD_URL_TTL_SECONDS } from "@/lib/storage";
import { newObjectKey, uploadRequestSchema } from "@/lib/uploads";
import { RATE_LIMITS } from "@/lib/rate-limit";

export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const resultId = parseId((await params).id);
  const { mimeType, sizeBytes } = await parseBody(req, uploadRequestSchema);

  const result = await prisma.labResult.findFirst({
    where: {
      id: resultId,
      patient: { userId: user.id, deletedAt: null },
      uploadedById: user.id,
    },
    select: { id: true, _count: { select: { files: true } } },
  });
  if (!result) throw notFound("Lab result not found");
  if (result._count.files >= 10) throw conflict("This result already has the maximum number of files");

  const key = newObjectKey(`patient-lab-results/${resultId}`);
  const uploadUrl = await presignUpload(key, mimeType, sizeBytes);
  return NextResponse.json({
    key,
    uploadUrl,
    method: "PUT",
    headers: { "Content-Type": mimeType },
    expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
  });
}, { rateLimit: RATE_LIMITS.upload });
