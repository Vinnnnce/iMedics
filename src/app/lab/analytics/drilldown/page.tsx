import { Suspense } from "react";
import { requireHisPage } from "@/lib/his/page";
import { DrilldownTable } from "@/components/analytics/drilldown-table";
import { PageSkeleton } from "@/components/ui/skeleton";

export default async function DrilldownPage() {
  const { can } = await requireHisPage("VIEW_ANALYTICS", ["HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"]);
  return <Suspense fallback={<PageSkeleton />}><DrilldownTable canIdentify={can("VIEW_PATIENT_DOCUMENTS")} /></Suspense>;
}
