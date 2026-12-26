import { PartnerManager } from "@/components/hospital/partner-manager";
import { requireHisPage } from "@/lib/his/page";

export default async function Page() {
  await requireHisPage("MANAGE_REFERRALS", ["HOSPITAL"]);
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hospital workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Partner providers</h1>
        <p className="mt-1 text-sm text-muted-foreground">External pharmacies, laboratories and diagnostic centres. Nothing is shared until a connection is accepted, scoped and activated; you can suspend or revoke at any time.</p>
      </div>
      <PartnerManager />
    </div>
  );
}
