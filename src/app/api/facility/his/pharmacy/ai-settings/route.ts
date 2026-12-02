import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { loadSettings } from "@/lib/pharmacy/insights";

const schema = z.object({ enabled: z.boolean().optional(), serviceLevel: z.number().min(0.8).max(0.999).optional(), expiryWindowDays: z.number().int().min(7).max(365).optional(), anomalyZScore: z.number().min(2).max(8).optional() });

export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  return NextResponse.json({ settings: await loadSettings(access.facility.id) });
});

// PUT — managers can tune thresholds or switch recommendations off entirely.
export const PUT = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL", "PHARMACY"]);
  const body = await parseBody(req, schema);
  const row = await prisma.inventoryAiSettings.upsert({ where: { facilityId: access.facility.id }, update: { ...body, updatedById: user.id }, create: { facilityId: access.facility.id, ...body, updatedById: user.id } });
  await auditHis(access, "INVENTORY_AI_SETTINGS_UPDATED", "InventoryAiSettings", access.facility.id, req, { details: body });
  return NextResponse.json({ settings: { enabled: row.enabled, serviceLevel: row.serviceLevel, expiryWindowDays: row.expiryWindowDays, anomalyZScore: row.anomalyZScore } });
});
