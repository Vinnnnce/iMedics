import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api";
import { platformRevenueByMonth, providerEarnings, refundSummary, reportOverview, subscriptionUsageByPlan } from "@/lib/reports";
import { requireAdminPermission } from "@/lib/superadmin/access";

// GET /api/admin/reports — platform revenue, provider earnings, refunds, subscriptions and usage by plan.
export const GET = withAuth(["ADMIN"], async (_req, { user }) => {
  await requireAdminPermission(user, "ANALYTICS", "VIEW");
  const [overview, revenue, earnings, refunds, usageByPlan] = await Promise.all([
    reportOverview(),
    platformRevenueByMonth(),
    providerEarnings(),
    refundSummary(),
    subscriptionUsageByPlan(),
  ]);
  return NextResponse.json({ overview, revenue, earnings, refunds, usageByPlan });
});
