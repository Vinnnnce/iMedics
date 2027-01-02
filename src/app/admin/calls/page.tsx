import { CallMetrics } from "@/components/admin/call-metrics";
import { requirePageRole } from "@/lib/guards";
import { requireSectionPage } from "@/lib/superadmin/access";

export default async function CallMetricsPage() {
  const staff = await requirePageRole("ADMIN");
  await requireSectionPage(staff, "SUPPORT");
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6">
      <h1 className="text-xl font-semibold tracking-tight">Telemedicine calls</h1>
      <CallMetrics />
    </div>
  );
}
