import { WardManager } from "@/components/his/ward-manager";
import { requireHisPage } from "@/lib/his/page";

export default async function WardsPage() {
  await requireHisPage("MANAGE_ENCOUNTERS", ["HOSPITAL"]);
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hospital workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Wards & beds</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ward configuration, bed inventory, occupancy, reservations, cleaning and isolation status. Refreshes every minute.
        </p>
      </div>
      <WardManager />
    </div>
  );
}
