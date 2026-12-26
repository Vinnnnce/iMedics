import { NursingDashboard } from "@/components/his/nursing-dashboard";
import { requireHisPage } from "@/lib/his/page";

export default async function NursingPage() {
  const { can } = await requireHisPage("VIEW_PATIENT_DOCUMENTS", ["HOSPITAL"]);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hospital workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Nursing</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record observations with their clinical timestamp and unit, manage care tasks (due, in progress, completed, deferred, escalated), administer medications (MAR) and hand over open items between shifts. Values are never automatically interpreted or flagged.
        </p>
      </div>
      <NursingDashboard canRecord={can("RECORD_NURSING")} canAdminister={can("ADMINISTER_MEDICATIONS")} />
    </div>
  );
}
