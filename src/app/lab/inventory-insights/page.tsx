import { InventoryInsights } from "@/components/hospital/inventory-insights";
import { requireHisPage } from "@/lib/his/page";

export default async function Page() {
  await requireHisPage("MANAGE_FORMULARY", ["HOSPITAL", "PHARMACY"]);
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Inventory insights</h1>
        <p className="mt-1 text-sm text-muted-foreground">Explainable reorder, expiry, stock-out and anomaly recommendations. A pharmacist decides; nothing is ordered or changed automatically.</p>
      </div>
      <InventoryInsights />
    </div>
  );
}
