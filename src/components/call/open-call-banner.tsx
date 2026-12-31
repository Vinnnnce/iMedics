import Link from "next/link";
import { Video } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatClinicDateTime } from "@/lib/format";

export interface OpenCall {
  id: string;
  withName: string;
  scheduledAt: Date;
}

/** The one place to look when a call is open: shown at the top of the screen. */
export function OpenCallBanner({ calls, isDoctor }: { calls: OpenCall[]; isDoctor: boolean }) {
  if (calls.length === 0) return null;
  return (
    <section aria-label="Calls open now" className="@container space-y-2">
      {calls.map((call) => (
        <div key={call.id} className="flex flex-col items-start gap-3 rounded-2xl border border-success/40 bg-success/10 p-4 @md:flex-row @md:items-center @md:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Video aria-hidden="true" className="size-5 shrink-0 text-success" />
            <div className="min-w-0">
              <p className="text-sm font-semibold break-words">Your video consultation with {call.withName} is open</p>
              <p className="text-xs text-muted-foreground">{formatClinicDateTime(call.scheduledAt)} (WAT)</p>
            </div>
          </div>
          <Link href={isDoctor ? `/doctor/booking-requests/${call.id}/call` : `/patient/appointments/${call.id}/call`} className={buttonVariants({ size: "touch" })}>
            {isDoctor ? "Start visit" : "Join call"}
          </Link>
        </div>
      ))}
    </section>
  );
}
