import { ProvidersView } from "@/components/admin/providers-view";
import { requirePageRole } from "@/lib/guards";
import { requireSectionPage } from "@/lib/superadmin/access";
import { can } from "@/lib/superadmin/permissions";

export default async function AdminProvidersPage() {
  const staff = await requirePageRole("ADMIN");
  const access = await requireSectionPage(staff, "DOCTORS");

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Providers</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Verification and payouts: each provider&#39;s onboarding checklist, verification state and settlement subaccount.
          Verifying a provider automatically creates their payout subaccount once their bank details are in.
        </p>
      </div>
      <ProvidersView canRetryPayouts={can(access.permissions, "PAYMENTS", "MANAGE")} />
    </div>
  );
}
