import { PageHeader } from "@/components/admin/ui";
import { PricingManager } from "@/components/admin/pricing-manager";
import { requirePageRole } from "@/lib/guards";
import { requireSectionPage } from "@/lib/superadmin/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const user = await requirePageRole("ADMIN");
  await requireSectionPage(user, "SUBSCRIPTIONS");

  const plans = await prisma.subscriptionPlan.findMany({
    orderBy: [{ audience: "asc" }, { sortOrder: "asc" }],
    include: {
      pricingVersions: { orderBy: { version: "desc" }, take: 20 },
      _count: { select: { subscriptions: true, facilitySubscriptions: true } },
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing"
        description="Manage the public price list. Every price change is versioned, audited and applied only to new or explicitly migrated subscriptions."
      />
      <PricingManager initialPlans={JSON.parse(JSON.stringify(plans))} />
    </div>
  );
}
