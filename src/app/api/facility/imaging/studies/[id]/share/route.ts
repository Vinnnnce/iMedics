import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { writeAudit } from "@/lib/audit";
import { appUrl } from "@/lib/notifications/email";
import { canAccessStudy, hashShareToken, MAX_SHARE_HOURS } from "@/lib/imaging/service";

const createSchema = z.object({ recipient: z.string().trim().min(2).max(200), purpose: z.string().trim().max(300).optional(), hours: z.number().int().min(1).max(MAX_SHARE_HOURS).default(72), maxViews: z.number().int().min(1).max(500).nullish() });
const revokeSchema = z.object({ shareId: z.string().uuid() });

async function ownStudy(id: string, facilityId: string) {
  const s = await prisma.diagnosticStudy.findUnique({ where: { id }, select: { id: true, performingFacilityId: true, orderingFacilityId: true, patientMatch: true } });
  if (!s || !canAccessStudy(s, facilityId)) throw notFound("Study not found");
  return s;
}

// POST — create an expiring, revocable link for an external specialist. The token is shown once; only its hash is stored.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "UPLOAD_MEDIA", req);
  const id = parseId((await params).id);
  const body = await parseBody(req, createSchema);
  await ownStudy(id, access.facility.id);
  const token = randomBytes(32).toString("base64url");
  const share = await prisma.studyShare.create({ data: { studyId: id, tokenHash: hashShareToken(token), recipient: body.recipient, purpose: body.purpose ?? null, expiresAt: new Date(Date.now() + body.hours * 3_600_000), maxViews: body.maxViews ?? null, createdById: user.id } });
  await prisma.studyAccessLog.create({ data: { studyId: id, actorId: user.id, shareId: share.id, action: "SHARE_CREATED", detail: body.recipient.slice(0, 120) } });
  await writeAudit({ userId: user.id, actorRole: user.role, action: "IMAGING_STUDY_SHARED", resourceType: "DiagnosticStudy", resourceId: id, facilityId: access.facility.id, details: { shareId: share.id, expiresAt: share.expiresAt.toISOString() }, req });
  return NextResponse.json({ shareId: share.id, url: `${appUrl().replace(/\/+$/, "")}/imaging/shared/${token}`, expiresAt: share.expiresAt }, { status: 201 });
});

// DELETE — revoke immediately.
export const DELETE = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "UPLOAD_MEDIA", req);
  const id = parseId((await params).id);
  const { shareId } = await parseBody(req, revokeSchema);
  await ownStudy(id, access.facility.id);
  const { count } = await prisma.studyShare.updateMany({ where: { id: shareId, studyId: id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!count) throw notFound("Active share not found");
  await prisma.studyAccessLog.create({ data: { studyId: id, actorId: user.id, shareId, action: "SHARE_REVOKED" } });
  return NextResponse.json({ ok: true });
});
