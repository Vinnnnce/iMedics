import { PlatformControl } from "@/components/admin/platform-control";
import { requirePageRole } from "@/lib/guards";
export default async function PlatformControlPage() {
  await requirePageRole("ADMIN");
  return <PlatformControl />;
}
