import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getObjectStream } from "@/lib/storage";
import { canAccessStudy } from "@/lib/imaging/service";

// GET /api/facility/imaging/instances/[id]?download=1 — the ORIGINAL stored bytes, unaltered. Downloads are logged separately.
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "VIEW_PATIENT_DOCUMENTS", req);
  const id = parseId((await params).id);
  const instance = await prisma.diagnosticInstance.findUnique({ where: { id }, include: { series: { select: { study: { select: { id: true, performingFacilityId: true, orderingFacilityId: true } } } } } });
  if (!instance || !canAccessStudy(instance.series.study, access.facility.id)) throw notFound("Image not found");
  const download = new URL(req.url).searchParams.get("download") === "1";
  if (download) {
    await enforceRateLimit(RATE_LIMITS.download, user.id);
    await prisma.studyAccessLog.create({ data: { studyId: instance.series.study.id, actorId: user.id, action: "DOWNLOAD", detail: instance.sopInstanceUid.slice(0, 64) } });
  }
  const { stream } = await getObjectStream(instance.storageKey);
  if (!stream) throw notFound("Image data unavailable");
  return new Response(stream, {
    headers: {
      "Content-Type": instance.mimeType, "Content-Length": String(instance.sizeBytes), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "X-Original-Sha256": instance.sha256, ...(download ? { "Content-Disposition": `attachment; filename="${instance.id}.dcm"` } : {}),
    },
  });
});
