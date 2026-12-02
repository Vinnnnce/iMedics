import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withAuth, parseBody } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { presignUpload } from "@/lib/storage";
import { stagingKey } from "@/lib/imaging/service";

const MAX_BYTES = 600 * 1024 * 1024;
const schema = z.object({ sizeBytes: z.number().int().min(1024).max(MAX_BYTES) });

// POST /api/facility/imaging/upload-url — a short-lived presigned PUT to a server-generated staging key. The browser uploads the
// original bytes directly to storage (no body-size limit); POST /studies then validates and promotes them.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "UPLOAD_MEDIA", req);
  await enforceRateLimit(RATE_LIMITS.upload, user.id);
  const { sizeBytes } = await parseBody(req, schema);
  const key = stagingKey(access.facility.id, randomUUID());
  return NextResponse.json({ key, url: await presignUpload(key, "application/dicom", sizeBytes), method: "PUT", headers: { "Content-Type": "application/dicom" } });
});
