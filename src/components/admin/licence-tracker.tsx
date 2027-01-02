import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LICENCE_WARNING_DAYS, type getLicenceTracker } from "@/lib/admin/licences";
import { formatDoctorNumber } from "@/lib/doctor-number";
import { formatDate } from "@/lib/format";

export function LicenceTracker({ expiring, missing, linkAccounts }: Awaited<ReturnType<typeof getLicenceTracker>> & { linkAccounts: boolean }) {
  const rowClass = "flex min-h-11 items-center justify-between gap-3 py-2 text-sm";
  return (
    <Card id="licences" className="beeline-card scroll-mt-20">
      <CardHeader><CardTitle className="text-base">Medical licence expiry</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {expiring.length === 0 && <p className="text-sm text-muted-foreground">No verified doctor has a licence expiring in the next {LICENCE_WARNING_DAYS} days.</p>}
        <ul className="divide-y divide-border">
          {expiring.map((d) => {
            const row = (
              <>
                <span className="min-w-0 truncate">
                  <span className="font-medium">{d.user.name}</span>
                  <span className="text-muted-foreground"> · {formatDoctorNumber(d.doctorNumber)} · {formatDate(d.licenseExpiry.toISOString())}</span>
                </span>
                <Badge variant={d.days <= 0 ? "destructive" : "secondary"} className="shrink-0 rounded-lg">
                  {d.days <= 0 ? "Expired" : `${d.days} day${d.days === 1 ? "" : "s"} left`}
                </Badge>
              </>
            );
            return (
              <li key={d.id}>
                {linkAccounts
                  ? <Link href={`/admin/users/${d.userId}`} className={`${rowClass} hover:bg-muted/40`}>{row}</Link>
                  : <div className={rowClass}>{row}</div>}
              </li>
            );
          })}
        </ul>
        {missing > 0 && <p className="text-xs text-muted-foreground">{missing} verified doctor{missing === 1 ? " has" : "s have"} no expiry date recorded, so cannot be tracked. Ask them to add it under Profile.</p>}
      </CardContent>
    </Card>
  );
}
