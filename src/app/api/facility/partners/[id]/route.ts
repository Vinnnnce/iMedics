import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";

const schema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  branchName: z.string().trim().max(120).nullish(),
  contactName: z.string().trim().max(120).nullish(),
  contactEmail: z.string().trim().toLowerCase().email().max(200).nullish(),
  contactPhone: z.string().trim().max(40).nullish(),
  operatingStatus: z.enum(["OPEN", "CLOSED", "LIMITED"]).optional(),
  serviceCatalogue: z.array(z.object({ code: z.string().trim().max(40), name: z.string().trim().max(160) })).max(500).optional(),
  referralRules: z.record(z.string(), z.unknown()).optional(),
  archived: z.boolean().optional(),
});

// PATCH /api/facility/partners/[id] — edit a partner; archiving needs its connection revoked first.
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_REFERRALS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const partner = await prisma.partnerOrganisation.findFirst({ where: { id, hospitalId: access.facility.id }, include: { connections: { select: { status: true } } } });
  if (!partner) throw notFound("Partner not found");
  if (body.archived && partner.connections.some((c) => ["ACTIVE", "SUSPENDED", "ACCEPTED", "INVITED"].includes(c.status))) throw conflict("Revoke the partner's connection before archiving it");
  const { archived, serviceCatalogue, referralRules, ...rest } = body;
  const updated = await prisma.partnerOrganisation.update({
    where: { id },
    data: { ...rest, ...(serviceCatalogue ? { serviceCatalogue: serviceCatalogue as never } : {}), ...(referralRules ? { referralRules: referralRules as never } : {}), ...(archived !== undefined ? { archivedAt: archived ? new Date() : null } : {}) },
  });
  await auditHis(access, "PARTNER_UPDATED", "PartnerOrganisation", id, req, { details: { fields: Object.keys(body) } });
  return NextResponse.json({ partner: updated });
});
