import { Suspense } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { DashboardPanel, PanelSkeleton, type PanelContext } from "@/components/admin/dashboard-panels";
import { PageHeader } from "@/components/admin/ui";
import { panelsFor } from "@/lib/admin/dashboards";
import { formatClinicDateTime } from "@/lib/format";
import { requirePageRole } from "@/lib/guards";
import { getAdminAccess } from "@/lib/superadmin/access";
import { can } from "@/lib/superadmin/permissions";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const user = await requirePageRole("ADMIN");
  const access = await getAdminAccess(user);
  if (!access || access.permissions.size === 0) {
    return (
      <>
        <PageHeader title="Welcome to the team" description="Your account is ready, but it has no role yet." />
        <Card className="beeline-card"><CardContent className="p-4 text-sm">Ask a Super Admin to add you to the team and assign your role. Your tools will appear here as soon as they do.</CardContent></Card>
      </>
    );
  }
  const ctx: PanelContext = { userId: user.id, sees: (section, verb = "VIEW") => can(access.permissions, section, verb) };
  const title = access.superAdmin ? "Super Admin" : access.roles.map((role) => role.name).join(", ") || "Overview";

  return (
    <>
      <PageHeader title={title} description={`As of ${formatClinicDateTime(new Date())}`} />
      <div className="space-y-8">
        {panelsFor(access).map((id) => <Suspense key={id} fallback={<PanelSkeleton />}><DashboardPanel id={id} ctx={ctx} /></Suspense>)}
      </div>
    </>
  );
}
