import Link from "next/link";
import { PharmacyDashboard } from "@/components/his/pharmacy-dashboard";
import { requireHisPage } from "@/lib/his/page";

export default async function PharmacyPage() {
  const { can } = await requireHisPage("VIEW_PATIENT_DOCUMENTS", ["HOSPITAL", "PHARMACY"]);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Facility workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Pharmacy</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Medication orders flow draft → submitted → reviewed → dispensed → completed. Allergies and this hospital’s own configured interaction rules are surfaced as advisory alerts — the system never invents rules, recommends dosing or integrates dispensing hardware.
        </p>
        {can("MANAGE_PATIENT_DATA_REQUESTS") && (
          <Link href="/lab/data-requests" className="mt-2 inline-block text-sm font-medium underline underline-offset-4">
            Review patient data requests
          </Link>
        )}
      </div>
      <PharmacyDashboard canOrder={can("ORDER_MEDICATIONS")} canReview={can("REVIEW_MEDICATIONS")} canManageFormulary={can("MANAGE_FORMULARY")} />
    </div>
  );
}
