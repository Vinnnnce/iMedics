import { Suspense } from "react";
import { requireHisPage } from "@/lib/his/page";
import { AnalyticsShell } from "@/components/analytics/shell";
import { PageSkeleton } from "@/components/ui/skeleton";

// Navigation only: every API and dashboard re-checks permissions on the server.
export default async function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  await requireHisPage(null, ["HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"]);
  return <Suspense fallback={<PageSkeleton />}><AnalyticsShell>{children}</AnalyticsShell></Suspense>;
}
