import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { PARTNER_KINDS, RELATIONSHIPS } from "@/lib/partners";

const createSchema = z.object({
  name: z.string().trim().min(2).max(160),
  kind: z.enum(PARTNER_KINDS),
  relationship: z.enum(RELATIONSHIPS).default("REFERRAL_PARTNER"),
  linkedFacilityId: z.string().uuid().nullish(),
  branchName: z.string().trim().max(120).nullish(),
  contactName: z.string().trim().max(120).nullish(),
  contactEmail: z.string().trim().toLowerCase().email().max(200).nullish(),
  contactPhone: z.string().trim().max(40).nullish(),
  serviceCatalogue: z.array(z.object({ code: z.string().trim().max(40), name: z.string().trim().max(160) })).max(500).default([]),
  referralRules: z.record(z.string(), z.unknown()).default({}),
});

// GET /api/facility/partners?kind= — the hospital's partner organisations with their connection state.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_REFERRALS", req, ["HOSPITAL"]);
  const kind = new URL(req.url).searchParams.get("kind");
  const partners = await prisma.partnerOrganisation.findMany({
    where: { hospitalId: access.facility.id, archivedAt: null, ...(kind ? { kind } : {}) }, orderBy: { name: "asc" },
    include: { connections: { select: { id: true, status: true, scopes: true, integrationMode: true, statusChangedAt: true, statusReason: true, inviteExpiresAt: true } } },
  });
  return NextResponse.json({ partners });
});

// POST /api/facility/partners — register an external pharmacy / laboratory / diagnostic centre (no data is shared yet).
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_REFERRALS", req, ["HOSPITAL"]);
  const body = await parseBody(req, createSchema);
  if (body.linkedFacilityId) {
    if (body.linkedFacilityId === access.facility.id) throw notFound("A hospital cannot be its own partner");
    const linked = await prisma.labStaffProfile.findFirst({ where: { id: body.linkedFacilityId, verificationStatus: "VERIFIED" }, select: { id: true } });
    if (!linked) throw notFound("Linked facility not found or not verified");
  }
  const partner = await prisma.partnerOrganisation.create({
    data: {
      hospitalId: access.facility.id, name: body.name, kind: body.kind, relationship: body.relationship, linkedFacilityId: body.linkedFacilityId ?? null,
      branchName: body.branchName ?? null, contactName: body.contactName ?? null, contactEmail: body.contactEmail ?? null, contactPhone: body.contactPhone ?? null,
      serviceCatalogue: body.serviceCatalogue as never, referralRules: body.referralRules as never,
    },
  });
  await auditHis(access, "PARTNER_CREATED", "PartnerOrganisation", partner.id, req, { details: { kind: body.kind, relationship: body.relationship } });
  return NextResponse.json({ partner }, { status: 201 });
});
