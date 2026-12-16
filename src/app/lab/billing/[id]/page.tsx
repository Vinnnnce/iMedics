import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { requireHisPage } from "@/lib/his/page";
import { formatDate } from "@/lib/format";
import { formatMoney, fromMinor, toMinor } from "@/lib/billing/money";
import { balanceMinor, INVOICE_STATUS_LABEL, money, PAYMENT_METHOD_LABEL } from "@/lib/billing/view";
import { reconcileInvoice } from "@/lib/billing/service";
import { InvoiceActions } from "@/components/billing/invoice-actions";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { facility, can } = await requireHisPage("TAKE_PAYMENTS");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const invoice = await prisma.facility_invoices.findFirst({
    where: { id, facilityId: facility.id },
    include: {
      facility_invoice_lines: { orderBy: { sortOrder: "asc" } },
      facility_invoice_payments: { orderBy: { receivedAt: "asc" } },
      facility_invoice_refunds: { orderBy: { createdAt: "asc" } },
      patients: { select: { caseNumber: true, firstName: true, lastName: true } },
    },
  });
  if (!invoice) notFound();
  const reconciliation = invoice.status === "DRAFT" ? null : await reconcileInvoice(facility.id, id);

  const refundedByPayment = new Map<string, number>();
  for (const r of invoice.facility_invoice_refunds) refundedByPayment.set(r.paymentId, (refundedByPayment.get(r.paymentId) ?? 0) + toMinor(r.amount));
  const paymentOptions = invoice.facility_invoice_payments.map((p) => {
    const refundable = toMinor(p.amount) - (refundedByPayment.get(p.id) ?? 0);
    return { id: p.id, receiptNumber: p.receiptNumber, refundable: fromMinor(refundable), label: `${p.receiptNumber} · ${money(p.amount, invoice.currency)} (up to ${formatMoney(refundable, invoice.currency)} refundable)` };
  });
  const balance = balanceMinor(invoice);
  const net = toMinor(invoice.amountPaid) - toMinor(invoice.amountRefunded);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 md:px-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href="/lab/billing" className="text-xs text-muted-foreground hover:underline print:hidden">← All invoices</Link>
          <h1 className="text-2xl font-bold">{invoice.invoiceNumber.startsWith("DRAFT-") ? "Draft invoice" : invoice.invoiceNumber}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{invoice.patients.firstName} {invoice.patients.lastName} ({invoice.patients.caseNumber}) · {facility.laboratoryName}</p>
        </div>
        <Badge variant={invoice.status === "PAID" ? "secondary" : "outline"} className="rounded-lg">{INVOICE_STATUS_LABEL[invoice.status]}</Badge>
      </div>

      <Card className="beeline-card"><CardContent className="p-4">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Item</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Price</th><th className="py-2 text-right font-medium">Amount</th></tr></thead>
          <tbody>
            {invoice.lines.map((l) => (
              <tr key={l.id} className="border-b last:border-0">
                <td className="py-2">{l.description}{toMinor(l.discount) > 0 && <span className="block text-xs text-muted-foreground">Discount {money(l.discount, invoice.currency)}</span>}</td>
                <td className="py-2 text-right">{l.quantity}</td>
                <td className="py-2 text-right">{money(l.unitPrice, invoice.currency)}</td>
                <td className="py-2 text-right">{money(l.lineTotal, invoice.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={3} className="pt-3 text-right font-semibold">Total</td><td className="pt-3 text-right font-semibold">{money(invoice.total, invoice.currency)}</td></tr>
            {invoice.status !== "DRAFT" && <tr><td colSpan={3} className="text-right text-muted-foreground">Paid, less refunds</td><td className="text-right text-muted-foreground">{formatMoney(net, invoice.currency)}</td></tr>}
            {balance > 0 && <tr><td colSpan={3} className="text-right font-semibold">Owing</td><td className="text-right font-semibold">{formatMoney(balance, invoice.currency)}</td></tr>}
          </tfoot>
        </table>
      </CardContent></Card>

      {(invoice.payments.length > 0 || invoice.refunds.length > 0) && (
        <section className="space-y-2" aria-labelledby="pay-h">
          <h2 id="pay-h" className="text-lg font-semibold">Receipts and refunds</h2>
          {invoice.payments.map((p) => (
            <Card key={p.id} className="beeline-card"><CardContent className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span>{p.receiptNumber} · {money(p.amount, invoice.currency)} · {PAYMENT_METHOD_LABEL[p.method]} <span className="text-muted-foreground">· {formatDate(p.receivedAt)}</span></span>
              <Link href={`/lab/billing/${invoice.id}/receipt/${p.id}`} className="text-sm font-medium text-primary hover:underline print:hidden">View receipt</Link>
            </CardContent></Card>
          ))}
          {invoice.refunds.map((r) => (
            <Card key={r.id} className="beeline-card"><CardContent className="p-3 text-sm">
              Refund {money(r.amount, invoice.currency)} <span className="text-muted-foreground">· {formatDate(r.createdAt)} · {r.reason}</span>
            </CardContent></Card>
          ))}
        </section>
      )}

      {reconciliation && (
        <p className={`text-xs ${reconciliation.balanced ? "text-muted-foreground" : "font-semibold text-destructive"}`} role={reconciliation.balanced ? undefined : "alert"}>
          {reconciliation.balanced ? "Reconciled: totals agree with the payment records and ledger." : "Reconciliation mismatch: this invoice's figures do not agree with its records. Do not take further action and contact support."}
        </p>
      )}

      {invoice.status === "VOID" && <p className="text-sm text-muted-foreground">Voided{invoice.voidReason ? `: ${invoice.voidReason}` : ""}.</p>}

      <InvoiceActions
        invoiceId={invoice.id}
        status={invoice.status}
        balance={fromMinor(balance)}
        payments={paymentOptions}
        canRefund={can("MANAGE_PAYOUTS")}
        netPaid={fromMinor(net)}
      />
    </div>
  );
}
