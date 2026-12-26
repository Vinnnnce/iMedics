import { InventoryInsights } from "@/components/hospital/inventory-insights";
import { requireHisPage } from "@/lib/his/page";

export default async function Page() {
  await requireHisPage("MANAGE_FORMULARY", ["HOSPITAL", "PHARMACY"]);
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Facility workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Inventory insights</h1>
        <p className="mt-1 text-sm text-muted-foreground">Explainable reorder, expiry, stock-out and anomaly recommendations. A pharmacist decides; nothing is ordered or changed automatically.</p>
      </div>
      <InventoryInsights />
    </div>
  );
}
