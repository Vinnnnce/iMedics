import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { forbidden } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { loadSettings, runInventoryInsights } from "@/lib/pharmacy/insights";
import { MODEL_VERSION } from "@/lib/pharmacy/forecast";

// GET — open and recent recommendations with their inputs, range and confidence.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const status = new URL(req.url).searchParams.get("status") ?? "PROPOSED";
  const [settings, items] = await Promise.all([
    loadSettings(access.facility.id),
    prisma.inventoryRecommendation.findMany({ where: { facilityId: access.facility.id, ...(status === "ALL" ? {} : { status }) }, orderBy: { createdAt: "desc" }, take: 200 }),
  ]);
  return NextResponse.json({ enabled: settings.enabled, modelVersion: MODEL_VERSION, recommendations: items, notice: "Recommendations are statistical prompts for a pharmacist to review. They never order, dispense or change stock, and are not for clinical decisions." });
});

// POST — re-run the analysis now (also suitable for a scheduled job).
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const settings = await loadSettings(access.facility.id);
  if (!settings.enabled) throw forbidden("Inventory recommendations are switched off for this facility");
  const summary = await runInventoryInsights(access.facility.id, settings);
  await auditHis(access, "INVENTORY_INSIGHTS_RUN", "InventoryRecommendation", access.facility.id, req, { details: summary });
  return NextResponse.json(summary);
});
