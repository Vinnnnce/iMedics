import { AdminNav } from "@/components/admin/admin-nav";
import { requirePageRole } from "@/lib/guards";
import { countPendingVerifications } from "@/lib/admin/overview";
import { getAdminAccess } from "@/lib/superadmin/access";
import { can } from "@/lib/superadmin/permissions";
import { AdminMfaVerification } from "@/components/admin/admin-mfa-verification";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const access = await getAdminAccess(await requirePageRole("ADMIN"));
  const pending = access && can(access.permissions, "DOCTORS", "APPROVE") ? await countPendingVerifications() : 0;
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-7xl gap-6 px-4 lg:grid-cols-[13rem_minmax(0,1fr)] md:px-0">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <AdminNav pending={pending} access={access && { superAdmin: access.superAdmin, permissions: [...access.permissions] }} />
      </aside>
      <div className="min-w-0 space-y-6"><AdminMfaVerification />{children}</div>
    </div>
  );
}
