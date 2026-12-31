import { CallMetrics } from "@/components/admin/call-metrics";
import { requirePageRole } from "@/lib/guards";

export default async function CallMetricsPage() {
  await requirePageRole("ADMIN");
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6">
      <h1 className="text-xl font-semibold tracking-tight">Telemedicine calls</h1>
      <CallMetrics />
    </div>
  );
}
