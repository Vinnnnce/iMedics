import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { requireHisPage } from "@/lib/his/page";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/billing/money";
import { balanceMinor, INVOICE_STATUS_LABEL, money } from "@/lib/billing/view";
import type { InvoiceStatus } from "@/lib/billing/invoice";

const FILTERS = [
  { key: "OUTSTANDING", label: "Outstanding" },
  { key: "DRAFT", label: "Drafts" },
  { key: "PAID", label: "Paid" },
  { key: "VOID", label: "Void" },
  { key: "ALL", label: "All" },
] as const;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { facility, can } = await requireHisPage("TAKE_PAYMENTS");
  const filter = FILTERS.some((f) => f.key === sp.status) ? sp.status! : "OUTSTANDING";

  const where = {
    facilityId: facility.id,
    ...(filter === "OUTSTANDING" ? { status: { in: ["ISSUED", "PARTIALLY_PAID"] as InvoiceStatus[] } } : filter === "ALL" ? {} : { status: filter as InvoiceStatus }),
  };
  const [invoices, open] = await Promise.all([
    prisma.facilityInvoice.findMany({
      where, orderBy: { createdAt: "desc" }, take: 100,
      select: { id: true, invoiceNumber: true, status: true, currency: true, total: true, amountPaid: true, amountRefunded: true, issuedAt: true, createdAt: true, patient: { select: { caseNumber: true, firstName: true, lastName: true } } },
    }),
    prisma.facilityInvoice.findMany({ where: { facilityId: facility.id, status: { in: ["ISSUED", "PARTIALLY_PAID"] } }, select: { status: true, total: true, amountPaid: true, amountRefunded: true } }),
  ]);
  const owed = open.reduce((sum, inv) => sum + balanceMinor(inv), 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Facility workspace</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Billing</h1>
          <p className="mt-1 text-sm text-muted-foreground">Invoices, receipts and refunds for this facility</p>
        </div>
        {can("TAKE_PAYMENTS") && <Link href="/lab/billing/new" className={cn(buttonVariants(), "rounded-xl")}>New invoice</Link>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="beeline-card"><CardContent className="p-4">
          <p className="text-xs text-muted-foreground">Owed by patients</p>
          <p className="mt-1 text-2xl font-bold">{formatMoney(owed)}</p>
          <p className="text-xs text-muted-foreground">{open.length} open invoice{open.length === 1 ? "" : "s"}</p>
        </CardContent></Card>
      </div>

      <nav aria-label="Invoice filter" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/lab/billing?status=${f.key}`} aria-current={filter === f.key ? "page" : undefined}
            className={cn(buttonVariants({ variant: filter === f.key ? "default" : "outline", size: "sm" }), "rounded-lg")}>{f.label}</Link>
        ))}
      </nav>

      {invoices.length === 0 && <Card><CardContent className="p-6 text-sm text-muted-foreground">No invoices in this view.</CardContent></Card>}

      <ul className="space-y-2">
        {invoices.map((inv) => {
          const balance = balanceMinor(inv);
          return (
            <li key={inv.id}>
              <Link href={`/lab/billing/${inv.id}`} className="block rounded-xl border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{inv.invoiceNumber.startsWith("DRAFT-") ? "Draft" : inv.invoiceNumber}
                    <span className="font-normal text-muted-foreground"> · {inv.patient.firstName} {inv.patient.lastName} ({inv.patient.caseNumber})</span></p>
                  <Badge variant={inv.status === "PAID" ? "secondary" : "outline"} className="rounded-lg">{INVOICE_STATUS_LABEL[inv.status]}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Total {money(inv.total, inv.currency)}{balance > 0 ? ` · owes ${formatMoney(balance, inv.currency)}` : ""} · {formatDate(inv.issuedAt ?? inv.createdAt)}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
