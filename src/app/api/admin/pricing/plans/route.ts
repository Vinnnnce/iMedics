import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { badRequest, conflict } from "@/lib/errors";
import { requireAdminPermission } from "@/lib/superadmin/access";

const createSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, "Use lowercase letters, numbers and dashes"),
  name: z.string().trim().min(2).max(80),
  audience: z.enum(["DOCTOR", "FACILITY"]),
  description: z.string().trim().max(400).optional(),
  monthlyPrice: z.number().min(0).max(100_000_000),
  annualPrice: z.number().min(0).max(100_000_000).nullish(),
  currency: z.string().trim().length(3).default("NGN"),
  trialDays: z.number().int().min(0).max(365).default(0),
  billingInterval: z.enum(["MONTHLY", "ANNUAL", "BOTH"]).default("MONTHLY"),
  consultationAllowance: z.number().int().min(0).max(100000).default(0),
  featureList: z.array(z.string().trim().max(80)).max(40).default([]),
  addons: z.array(z.string().trim().max(80)).max(40).default([]),
  limits: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).optional(),
  recommended: z.boolean().default(false),
  promoLabel: z.string().trim().max(60).optional(),
  sortOrder: z.number().int().min(0).max(1000).default(0),
  reason: z.string().trim().min(5).max(300).optional(),
});

// GET /api/admin/pricing/plans — every plan with its price history and live subscriber counts.
export const GET = withAuth(["ADMIN"], async (_req, { user }) => {
  await requireAdminPermission(user, "SUBSCRIPTIONS", "VIEW");
  const plans = await prisma.subscriptionPlan.findMany({
    orderBy: [{ audience: "asc" }, { sortOrder: "asc" }],
    include: {
      pricingVersions: { orderBy: { version: "desc" }, take: 20 },
      _count: { select: { subscriptions: true, facilitySubscriptions: true } },
    },
  });
  return NextResponse.json({ plans });
});

/**
 * POST /api/admin/pricing/plans — create a plan. New plans start as DRAFT with
 * version 1; nothing is visible on the public pricing page until it is published.
 */
export const POST = withAuth(["ADMIN"], async (req, { user }) => {
  await requireAdminPermission(user, "SUBSCRIPTIONS", "CREATE");
  const input = await parseBody(req, createSchema);
  const existing = await prisma.subscriptionPlan.findUnique({ where: { code: input.code }, select: { id: true } });
  if (existing) throw conflict("A plan with that code already exists");
  if (input.billingInterval === "ANNUAL" && input.annualPrice == null) throw badRequest("An annual plan needs an annual price");

  const snapshot = {
    monthlyPrice: input.monthlyPrice, annualPrice: input.annualPrice ?? null, currency: input.currency,
    trialDays: input.trialDays, consultationAllowance: input.consultationAllowance, featureList: input.featureList,
  };

  const plan = await prisma.$transaction(async (tx) => {
    const created = await tx.subscriptionPlan.create({
      data: {
        code: input.code, name: input.name, audience: input.audience,
        description: input.description ?? null,
        monthlyPrice: input.monthlyPrice, annualPrice: input.annualPrice ?? null, currency: input.currency,
        trialDays: input.trialDays, billingInterval: input.billingInterval,
        consultationAllowance: input.consultationAllowance,
        featureList: input.featureList, addons: input.addons,
        limits: input.limits ?? undefined,
        recommended: input.recommended, promoLabel: input.promoLabel ?? null,
        sortOrder: input.sortOrder, active: false, status: "DRAFT", version: 1,
        audienceKinds: [input.audience], updatedById: user.id,
        features: { featureList: input.featureList, addons: input.addons, pricingConfirmed: false },
      },
    });
    await tx.pricingPlanVersion.create({
      data: {
        planId: created.id, version: 1, monthlyPrice: input.monthlyPrice,
        annualPrice: input.annualPrice ?? null, currency: input.currency,
        snapshot, status: "DRAFT", createdById: user.id, reason: input.reason ?? "Initial draft",
      },
    });
    return created;
  });

  await writeAudit({
    userId: user.id, actorRole: user.role, action: "PRICING_PLAN_CREATED", resourceType: "SubscriptionPlan",
    resourceId: plan.id, details: { code: plan.code, audience: plan.audience, monthlyPrice: String(plan.monthlyPrice) }, req,
  });
  return NextResponse.json({ plan }, { status: 201 });
});
