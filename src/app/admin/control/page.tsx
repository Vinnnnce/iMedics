import { PlatformControl } from "@/components/admin/platform-control";
import { requirePageRole } from "@/lib/guards";
import { requireSuperAdminPage } from "@/lib/superadmin/access";
export default async function PlatformControlPage() {
  await requireSuperAdminPage(await requirePageRole("ADMIN"));
  return <PlatformControl />;
}
