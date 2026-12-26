import { Suspense } from "react";
import { requirePageRole } from "@/lib/guards";
import { DashboardView } from "@/components/analytics/dashboard-view";

// A doctor's own practice statistics. Drill-downs are not offered: patient lists stay in the consultation records.
export default async function DoctorPerformancePage() {
  await requirePageRole("DOCTOR");
  return (
    <div className="mx-auto w-full max-w-[1200px] p-4 sm:p-6 lg:p-8">
      <Suspense fallback={<p role="status" className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">Loading performance…</p>}><DashboardView endpoint="/api/doctors/me/performance" dashboard="doctor-performance" initialTitle="My performance" /></Suspense>
    </div>
  );
}
