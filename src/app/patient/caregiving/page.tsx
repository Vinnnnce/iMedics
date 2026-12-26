import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { requirePageRole } from "@/lib/guards";
import { formatDate } from "@/lib/format";
import { patientsICareFor, pendingInvitationsFor } from "@/lib/caregiver/service";
import { scopeLabel } from "@/lib/caregiver/labels";
import { InvitationActions } from "@/components/caregiver/invitation-actions";

/** For someone invited to see a relative's record: answer invitations, and open what has been shared with you. */
export default async function CaregivingPage() {
  const user = await requirePageRole("PATIENT");
  const [invitations, patients] = await Promise.all([pendingInvitationsFor(user), patientsICareFor(user.id)]);

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Care for someone</h1>
        <p className="mt-2 text-muted-foreground">Records that people have chosen to share with you</p>
      </div>

      <section className="space-y-3" aria-labelledby="inv-h">
        <h2 id="inv-h" className="text-lg font-semibold">Invitations</h2>
        {invitations.length === 0 && <p className="rounded-3xl border border-dashed p-6 text-sm text-muted-foreground">No invitations are waiting for you.</p>}
        {invitations.map((i) => (
          <Card key={i.id} className="rounded-3xl border-border/80 shadow-none">
            <CardContent className="space-y-2 p-4">
              <p className="text-sm font-semibold">{i.patient.firstName} {i.patient.lastName} <span className="font-normal text-muted-foreground">wants to share with you</span></p>
              <p className="text-xs text-muted-foreground">They would share: {i.scopes.map(scopeLabel).join(", ")}. Access ends {formatDate(i.expiresAt)}.</p>
              <InvitationActions id={i.id} />
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="space-y-3" aria-labelledby="sh-h">
        <h2 id="sh-h" className="text-lg font-semibold">Shared with you</h2>
        {patients.length === 0 && <p className="rounded-3xl border border-dashed p-6 text-sm text-muted-foreground">Nobody is sharing a record with you right now.</p>}
        {patients.map((p) => (
          <Card key={p.id} className="rounded-3xl border-border/80 shadow-none">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{p.patient.firstName} {p.patient.lastName}</p>
                <p className="text-xs text-muted-foreground">{p.scopes.map(scopeLabel).join(", ")} · until {formatDate(p.expiresAt)}</p>
              </div>
              <Link href={`/patient/caregiving/${p.patientId}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-lg")}>Open</Link>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
