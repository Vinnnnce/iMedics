import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireAdminPermission } from "@/lib/superadmin/access";

const schema = z.object({
  planId: z.string().uuid().optional(),
  monthlyPrice: z.number().min(0).max(100_000_000).optional(),
  annualPrice: z.number().min(0).max(100_000_000).nullish(),
  customers: z.number().int().min(0).max(1_000_000).default(100),
  discountPct: z.number().min(0).max(90).default(0),
  audience: z.enum(["DOCTOR", "FACILITY"]).default("FACILITY"),
  currency: z.string().trim().length(3).default("NGN"),
});

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * POST /api/admin/pricing/simulate — revenue what-if for a proposed price. Reads the
 * plan's current subscriber count when a plan is supplied; never writes anything.
 */
export const POST = withAuth(["ADMIN"], async (req, { user }) => {
  await requireAdminPermission(user, "SUBSCRIPTIONS", "VIEW");
  const input = await parseBody(req, schema);
  let monthly = input.monthlyPrice;
  let currency = input.currency;
  let existing = 0;

  if (input.planId) {
    const plan = await prisma.subscriptionPlan.findUnique({ where: { id: input.planId }, select: { monthlyPrice: true, currency: true, audience: true } });
    if (!plan) throw notFound("Plan not found");
    monthly = monthly ?? Number(plan.monthlyPrice);
    currency = plan.currency;
    existing = plan.audience === "FACILITY"
      ? await prisma.facilitySubscription.count({ where: { planId: input.planId, status: { in: ["ACTIVE", "TRIALING"] } } })
      : await prisma.doctorSubscription.count({ where: { planId: input.planId, status: "ACTIVE" } });
  }
  if (monthly === undefined) throw notFound("Provide a plan or a monthly price");

  const net = round2(monthly * (1 - input.discountPct / 100));
  const annual = input.annualPrice ?? round2(monthly * 12 * 0.8);
  const customers = input.customers || existing;

  return NextResponse.json({
    currency,
    currentSubscribers: existing,
    proposed: { monthlyPrice: monthly, netMonthly: net, annualPrice: annual, discountPct: input.discountPct },
    projections: {
      customers,
      monthlyRevenue: round2(net * customers),
      annualRevenue: round2(annual * customers),
      annualDiscountValue: round2(monthly * 12 - annual),
      revenueAtCurrentPrice: existing ? round2(monthly * existing) : null,
    },
  });
});
