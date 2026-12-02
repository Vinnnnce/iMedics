import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";

const schema = z.object({ decision: z.enum(["APPROVED", "REJECTED", "OVERRIDDEN"]), reason: z.string().trim().min(3).max(400) });

// PATCH — a pharmacist records their decision. Approving records intent only: no order is placed and no stock moves automatically.
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const rec = await prisma.inventoryRecommendation.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!rec) throw notFound("Recommendation not found");
  if (rec.status !== "PROPOSED") throw conflict(`Already ${rec.status.toLowerCase()}`);
  if (!body.reason) throw badRequest("A reason is required");
  const { count } = await prisma.inventoryRecommendation.updateMany({ where: { id, status: "PROPOSED" }, data: { status: body.decision, decidedById: user.id, decidedAt: new Date(), decisionReason: body.reason } });
  if (!count) throw conflict("Someone else just decided this recommendation");
  await auditHis(access, "INVENTORY_RECOMMENDATION_DECIDED", "InventoryRecommendation", id, req, { details: { kind: rec.kind, decision: body.decision } });
  return NextResponse.json({ ok: true, status: body.decision });
});
