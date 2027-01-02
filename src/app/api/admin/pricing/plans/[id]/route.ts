import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireAdminPermission } from "@/lib/superadmin/access";

const metadataSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(400).nullish(),
  featureList: z.array(z.string().trim().max(80)).max(40).optional(),
  addons: z.array(z.string().trim().max(80)).max(40).optional(),
  limits: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).nullish(),
  recommended: z.boolean().optional(),
  promoLabel: z.string().trim().max(60).nullish(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  reason: z.string().trim().min(5).max(300).optional(),
});

const actionSchema = z.object({
  action: z.enum(["save-draft", "publish", "archive", "restore", "migrate", "new-version"]),
  monthlyPrice: z.number().min(0).max(100_000_000).optional(),
  annualPrice: z.number().min(0).max(100_000_000).nullish(),
  currency: z.string().trim().length(3).optional(),
  trialDays: z.number().int().min(0).max(365).optional(),
  billingInterval: z.enum(["MONTHLY", "ANNUAL", "BOTH"]).optional(),
  consultationAllowance: z.number().int().min(0).max(100000).optional(),
  effectiveFrom: z.coerce.date().optional(),
  versionId: z.string().uuid().optional(),
  reason: z.string().trim().min(5).max(500),
  /** migrate: apply a published price version to existing subscribers at their next renewal. */
  subscriptionIds: z.array(z.string().uuid()).max(5000).optional(),
});

async function findPlan(id: string) {
  const plan = await prisma.subscriptionPlan.findUnique({
    where: { id },
    include: { pricingVersions: { orderBy: { version: "desc" } } },
  });
  if (!plan) throw notFound("Plan not found");
  return plan;
}

// GET /api/admin/pricing/plans/[id] — plan, version history and billing impact.
export const GET = withAuth<{ id: string }>(["ADMIN"], async (req, { user, params }) => {
  await requireAdminPermission(user, "SUBSCRIPTIONS", "VIEW");
  const id = parseId((await params).id);
  const plan = await findPlan(id);
  const [doctorSubs, facilitySubs] = await Promise.all([
    prisma.doctorSubscription.count({ where: { planId: id } }),
    prisma.facilitySubscription.count({ where: { planId: id } }),
  ]);
  return NextResponse.json({ plan, impact: { doctorSubscriptions: doctorSubs, facilitySubscriptions: facilitySubs } });
});

/**
 * PATCH /api/admin/pricing/plans/[id] — marketing metadata only. Prices are never
 * changed here; they go through a PricingPlanVersion so existing subscribers keep
 * billing on the version they bought.
 */
export const PATCH = withAuth<{ id: string }>(["ADMIN"], async (req, { user, params }) => {
  await requireAdminPermission(user, "SUBSCRIPTIONS", "EDIT");
  const id = parseId((await params).id);
  const data = await parseBody(req, metadataSchema);
  const plan = await findPlan(id);
  const update: Record<string, unknown> = {};
  for (const key of ["name", "description", "featureList", "addons", "limits", "recommended", "promoLabel", "sortOrder"] as const) {
    if (data[key] !== undefined) update[key] = data[key];
  }
  if (!Object.keys(update).length) throw badRequest("Nothing to update");
  update.updatedById = user.id;
  const saved = await prisma.subscriptionPlan.update({ where: { id }, data: update });
  await writeAudit({
    userId: user.id, actorRole: user.role, action: "PRICING_PLAN_UPDATED", resourceType: "SubscriptionPlan",
    resourceId: id, details: { code: plan.code, fields: Object.keys(update), reason: data.reason ?? null }, req,
  });
  return NextResponse.json({ plan: saved });
});

// POST /api/admin/pricing/plans/[id] — version lifecycle and controlled migration.
export const POST = withAuth<{ id: string }>(["ADMIN"], async (req, { user, params }) => {
  await requireAdminPermission(user, "SUBSCRIPTIONS", "MANAGE");
  const id = parseId((await params).id);
  const data = await parseBody(req, actionSchema);
  const plan = await findPlan(id);
  const now = new Date();
  const currentVersion = plan.pricingVersions.find((v) => v.status === "PUBLISHED");

  if (data.action === "save-draft" || data.action === "new-version") {
    const nextVersion = (plan.pricingVersions[0]?.version ?? 0) + 1;
    const monthly = data.monthlyPrice ?? Number(plan.monthlyPrice);
    const version = await prisma.$transaction(async (tx) => {
      if (data.action === "save-draft") {
        await tx.pricingPlanVersion.updateMany({ where: { planId: id, status: "DRAFT" }, data: { status: "DISCARDED" } });
      }
      return tx.pricingPlanVersion.create({
        data: {
          planId: id, version: nextVersion, monthlyPrice: monthly,
          annualPrice: data.annualPrice ?? plan.annualPrice, currency: data.currency ?? plan.currency,
          snapshot: {
            monthlyPrice: monthly, annualPrice: data.annualPrice ?? (plan.annualPrice ? Number(plan.annualPrice) : null),
            currency: data.currency ?? plan.currency, trialDays: data.trialDays ?? plan.trialDays,
            consultationAllowance: data.consultationAllowance ?? plan.consultationAllowance,
            billingInterval: data.billingInterval ?? plan.billingInterval,
            name: plan.name, featureList: plan.featureList, addons: plan.addons,
          },
          status: "DRAFT", createdById: user.id, reason: data.reason,
        },
      });
    });
    await writeAudit({
      userId: user.id, actorRole: user.role, action: "PRICING_VERSION_DRAFTED", resourceType: "SubscriptionPlan",
      resourceId: id, details: { version: version.version, monthlyPrice: data.monthlyPrice ?? null, reason: data.reason }, req,
    });
    return NextResponse.json({ version }, { status: 201 });
  }

  if (data.action === "publish") {
    const target = data.versionId
      ? plan.pricingVersions.find((v) => v.id === data.versionId)
      : plan.pricingVersions.find((v) => v.status === "DRAFT");
    if (!target) throw badRequest("No draft version to publish. Save a draft first.");
    if (target.status === "PUBLISHED") throw conflict("That version is already published");
    const effectiveFrom = data.effectiveFrom ?? now;

    const result = await prisma.$transaction(async (tx) => {
      // Grandfather every existing subscriber onto the version they were sold under so a
      // published price change cannot alter their billing retroactively.
      const pin = currentVersion?.id ?? null;
      if (pin) {
        await tx.doctorSubscription.updateMany({ where: { planId: id, pricingVersionId: null }, data: { pricingVersionId: pin } });
        await tx.facilitySubscription.updateMany({ where: { planId: id, pricingVersionId: null }, data: { pricingVersionId: pin } });
      }
      await tx.pricingPlanVersion.updateMany({ where: { planId: id, status: "PUBLISHED" }, data: { status: "SUPERSEDED" } });
      const published = await tx.pricingPlanVersion.update({
        where: { id: target.id },
        data: { status: "PUBLISHED", publishedAt: now, effectiveFrom },
      });
      const snapshot = published.snapshot as Record<string, unknown>;
      const updated = await tx.subscriptionPlan.update({
        where: { id },
        data: {
          monthlyPrice: published.monthlyPrice,
          annualPrice: published.annualPrice,
          currency: published.currency,
          trialDays: typeof snapshot.trialDays === "number" ? snapshot.trialDays : plan.trialDays,
          consultationAllowance: typeof snapshot.consultationAllowance === "number" ? snapshot.consultationAllowance : plan.consultationAllowance,
          billingInterval: typeof snapshot.billingInterval === "string" ? snapshot.billingInterval : plan.billingInterval,
          status: "PUBLISHED", active: true, publishedAt: now, effectiveFrom,
          version: published.version, updatedById: user.id,
        },
      });
      return { plan: updated, version: published, grandfatheredFrom: pin };
    });

    await writeAudit({
      userId: user.id, actorRole: user.role, action: "PRICING_VERSION_PUBLISHED", resourceType: "SubscriptionPlan",
      resourceId: id, details: { version: result.version.version, effectiveFrom, previousVersion: currentVersion?.version ?? null, reason: data.reason }, req,
    });
    return NextResponse.json(result);
  }

  if (data.action === "archive" || data.action === "restore") {
    if (data.action === "archive" && plan.audience === "FACILITY") {
      const live = await prisma.facilitySubscription.count({ where: { planId: id, status: { in: ["ACTIVE", "TRIALING"] } } });
      if (live > 0) throw conflict(`${live} facility subscription(s) still use this plan. Migrate them before archiving.`);
    }
    const saved = await prisma.subscriptionPlan.update({
      where: { id },
      data: { status: data.action === "archive" ? "ARCHIVED" : "PUBLISHED", active: data.action === "restore", updatedById: user.id },
    });
    await writeAudit({
      userId: user.id, actorRole: user.role, action: data.action === "archive" ? "PRICING_PLAN_ARCHIVED" : "PRICING_PLAN_RESTORED",
      resourceType: "SubscriptionPlan", resourceId: id, details: { reason: data.reason }, req,
    });
    return NextResponse.json({ plan: saved });
  }

  // migrate — explicit, audited move of named subscriptions to a published price version.
  const targetVersion = data.versionId
    ? plan.pricingVersions.find((v) => v.id === data.versionId)
    : currentVersion;
  if (!targetVersion || targetVersion.status !== "PUBLISHED") throw badRequest("Select a published version to migrate to");
  const ids = data.subscriptionIds ?? [];
  if (!ids.length) throw badRequest("Select the subscriptions to migrate");

  const [doctors, facilities] = await Promise.all([
    prisma.doctorSubscription.updateMany({ where: { planId: id, id: { in: ids } }, data: { pricingVersionId: targetVersion.id } }),
    prisma.facilitySubscription.updateMany({ where: { planId: id, id: { in: ids } }, data: { pricingVersionId: targetVersion.id } }),
  ]);
  await writeAudit({
    userId: user.id, actorRole: user.role, action: "PRICING_SUBSCRIPTIONS_MIGRATED", resourceType: "SubscriptionPlan",
    resourceId: id, details: { version: targetVersion.version, doctorSubscriptions: doctors.count, facilitySubscriptions: facilities.count, reason: data.reason }, req,
  });
  return NextResponse.json({ migrated: doctors.count + facilities.count, version: targetVersion.version });
});
