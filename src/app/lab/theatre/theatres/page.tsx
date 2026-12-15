import Link from "next/link";
import { requireHisPage } from "@/lib/his/page";
import { TheatreManager } from "@/components/theatre/theatre-manager";

export default async function TheatresPage() {
  const { can } = await requireHisPage("VIEW_OPERATIONS");
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 md:px-0">
      <div>
        <Link href="/lab/theatre" className="text-xs text-primary hover:underline">← Operating theatre</Link>
        <h1 className="mt-1 text-2xl font-bold">Theatres</h1>
        <p className="mt-1 text-sm text-muted-foreground">Register theatre rooms, their location and equipment. Rooms in maintenance cannot be booked.</p>
      </div>
      <TheatreManager canManage={can("MANAGE_OPERATIONS")} />
    </div>
  );
}
