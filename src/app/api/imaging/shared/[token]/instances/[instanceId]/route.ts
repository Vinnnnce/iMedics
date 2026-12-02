import { prisma } from "@/lib/prisma";
import { forbidden, notFound } from "@/lib/errors";
import { apiHandler } from "@/lib/api";
import type { NextRequest } from "next/server";
import { enforceAnonymousRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getObjectStream } from "@/lib/storage";
import { hashShareToken, shareProblem } from "@/lib/imaging/service";

// GET /api/imaging/shared/[token]/instances/[instanceId] — original bytes for one image of the shared study only.
export const GET = apiHandler<{ token: string; instanceId: string }>(async (req: NextRequest, ctx) => {
  await enforceAnonymousRateLimit(RATE_LIMITS.download, req, { failOpen: false });
  const { token, instanceId } = await ctx.params;
  const share = await prisma.studyShare.findUnique({ where: { tokenHash: hashShareToken(token) } });
  if (!share || shareProblem({ ...share, maxViews: null }, new Date())) throw forbidden("This link is not valid");
  const instance = await prisma.diagnosticInstance.findFirst({ where: { id: instanceId, series: { studyId: share.studyId } } });
  if (!instance) throw notFound("Image not found");
  const { stream } = await getObjectStream(instance.storageKey);
  if (!stream) throw notFound("Image data unavailable");
  return new Response(stream, { headers: { "Content-Type": instance.mimeType, "Content-Length": String(instance.sizeBytes), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});
