import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/pricing — the published public price list. Only plans with status
 * PUBLISHED and active are returned, together with the published version that
 * backs each price so the site can show "effective from" and version numbers.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const audience = url.searchParams.get("audience");
  const plans = await prisma.subscriptionPlan.findMany({
    where: {
      status: "PUBLISHED",
      active: true,
      ...(audience === "DOCTOR" || audience === "FACILITY" ? { audience } : {}),
    },
    orderBy: [{ audience: "asc" }, { sortOrder: "asc" }],
    select: {
      id: true, code: true, name: true, audience: true, description: true,
      monthlyPrice: true, annualPrice: true, currency: true, trialDays: true,
      billingInterval: true, consultationAllowance: true, featureList: true,
      addons: true, limits: true, recommended: true, promoLabel: true, version: true,
      effectiveFrom: true, audienceKinds: true,
      pricingVersions: { where: { status: "PUBLISHED" }, orderBy: { version: "desc" }, take: 1, select: { version: true, publishedAt: true, effectiveFrom: true, snapshot: true } },
    },
  });
  return NextResponse.json(
    { plans, generatedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}
