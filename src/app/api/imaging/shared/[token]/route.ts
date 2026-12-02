import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { forbidden, notFound } from "@/lib/errors";
import { apiHandler } from "@/lib/api";
import type { NextRequest } from "next/server";
import { enforceAnonymousRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { hashShareToken, shareProblem } from "@/lib/imaging/service";

// GET /api/imaging/shared/[token] — read-only study metadata for an external specialist holding a valid link.
// Public by design (the unguessable token is the credential): rate limited, expiring, revocable, view-limited and fully logged.
export const GET = apiHandler<{ token: string }>(async (req: NextRequest, ctx) => {
  await enforceAnonymousRateLimit(RATE_LIMITS.download, req, { failOpen: false });
  const { token } = await ctx.params;
  const share = await prisma.studyShare.findUnique({
    where: { tokenHash: hashShareToken(token) },
    include: { study: { select: { id: true, modality: true, bodyPart: true, description: true, studyDate: true, patientMatch: true, series: { orderBy: { seriesNumber: "asc" }, select: { id: true, description: true, modality: true, instances: { orderBy: { instanceNumber: "asc" }, select: { id: true, instanceNumber: true, frames: true, rows: true, columns: true, transferSyntax: true, mimeType: true } } } } } } },
  });
  if (!share) throw notFound("Link not found");
  const problem = shareProblem(share, new Date());
  if (problem) throw forbidden(problem === "REVOKED" ? "This link was revoked" : problem === "EXPIRED" ? "This link has expired" : "This link has reached its view limit");
  // The first metadata open counts as a view (atomic, so concurrent opens cannot exceed the limit).
  const counted = await prisma.studyShare.updateMany({ where: { id: share.id, revokedAt: null, expiresAt: { gt: new Date() }, ...(share.maxViews != null ? { viewCount: { lt: share.maxViews } } : {}) }, data: { viewCount: { increment: 1 } } });
  if (!counted.count) throw forbidden("This link is no longer valid");
  await prisma.studyAccessLog.create({ data: { studyId: share.study.id, shareId: share.id, action: "SHARED_VIEW", detail: share.recipient.slice(0, 120) } });
  // No patient identifiers are returned to a shared-link viewer.
  return NextResponse.json({ study: { ...share.study, id: undefined }, recipient: share.recipient, expiresAt: share.expiresAt });
});
