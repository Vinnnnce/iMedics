import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { requireHisPage } from "@/lib/his/page";
import { formatDate } from "@/lib/format";
import { queueForPharmacy } from "@/lib/pharmacy/fulfilment-service";
import { FULFILMENT_STATUS_LABEL, type FulfilmentStatus } from "@/lib/pharmacy/fulfilment";

const FILTERS: { key: string; label: string; status?: FulfilmentStatus }[] = [
  { key: "OPEN", label: "Open" },
  { key: "DISPENSED", label: "Dispensed", status: "DISPENSED" },
  { key: "REJECTED", label: "Declined", status: "REJECTED" },
];

export default async function DispensingQueuePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { facility } = await requireHisPage("REVIEW_MEDICATIONS", ["PHARMACY"]);
  const active = FILTERS.find((f) => f.key === sp.status) ?? FILTERS[0];
  const requests = await queueForPharmacy(facility.id, active.status);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Dispensing</h1>
        <p className="mt-1 text-sm text-muted-foreground">Prescriptions patients have sent to this pharmacy</p>
      </div>
      <nav aria-label="Request filter" className="flex gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/lab/pharmacy/dispensing?status=${f.key}`} aria-current={active.key === f.key ? "page" : undefined}
            className={cn(buttonVariants({ variant: active.key === f.key ? "default" : "outline", size: "sm" }), "rounded-lg")}>{f.label}</Link>
        ))}
      </nav>
      {requests.length === 0 && <p className="text-sm text-muted-foreground">Nothing here.</p>}
      <ul className="space-y-2">
        {requests.map((r) => (
          <li key={r.id}>
            <Link href={`/lab/pharmacy/dispensing/${r.id}`} className="block rounded-xl border bg-card p-4 transition hover:bg-muted/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">{r.patient.firstName} {r.patient.lastName} <span className="font-normal text-muted-foreground">({r.patient.caseNumber})</span></p>
                <Badge variant={r.status === "DISPENSED" ? "secondary" : "outline"} className="rounded-lg">{FULFILMENT_STATUS_LABEL[r.status]}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {r.items.map((i) => `${i.drugName} ${i.quantityDispensed}/${i.quantityPrescribed}`).join(" · ")} · sent {formatDate(r.requestedAt)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
