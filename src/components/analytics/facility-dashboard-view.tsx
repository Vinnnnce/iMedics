"use client";

import { useSearchParams } from "next/navigation";
import { DashboardView } from "./dashboard-view";

export function FacilityDashboardView({ endpoint, dashboard, initialTitle, exportReport }: { endpoint: string; dashboard: string; initialTitle: string; exportReport?: string }) {
  const search = useSearchParams();
  return <DashboardView key={`${endpoint}?${search.toString()}`} endpoint={endpoint} dashboard={dashboard} initialTitle={initialTitle} exportReport={exportReport} />;
}
