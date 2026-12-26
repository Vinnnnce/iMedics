import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireHisPage } from "@/lib/his/page";
import { formatDate } from "@/lib/format";
import { money, PAYMENT_METHOD_LABEL } from "@/lib/billing/view";
import { PrintButton } from "@/components/billing/print-button";

/** A printable receipt. The browser's print dialog also saves it as a PDF. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  const { id, paymentId } = await params;
  const { facility } = await requireHisPage("TAKE_PAYMENTS");
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!uuid.test(id) || !uuid.test(paymentId)) notFound();
  const payment = await prisma.facilityInvoicePayment.findFirst({
    where: { id: paymentId, invoiceId: id, facilityId: facility.id },
    include: { invoice: { select: { invoiceNumber: true, currency: true, patient: { select: { caseNumber: true, firstName: true, lastName: true } } } } },
  });
  if (!payment) notFound();
  const { invoice } = payment;

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-6 sm:px-6 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/lab/billing/${id}`} className="text-sm text-muted-foreground hover:underline">← Back to invoice</Link>
        <PrintButton />
      </div>
      <article className="space-y-4 rounded-xl border bg-card p-4 sm:p-6 print:border-0 print:p-0" aria-label={`Receipt ${payment.receiptNumber}`}>
        <header className="border-b pb-3">
          <h1 className="text-xl font-bold">{facility.laboratoryName}</h1>
          <p className="text-sm text-muted-foreground">Payment receipt</p>
        </header>
        <dl className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-x-2 gap-y-2 break-words text-sm">
          <dt className="text-muted-foreground">Receipt no.</dt><dd className="font-medium">{payment.receiptNumber}</dd>
          <dt className="text-muted-foreground">Date</dt><dd>{formatDate(payment.receivedAt)}</dd>
          <dt className="text-muted-foreground">Received from</dt><dd>{invoice.patient.firstName} {invoice.patient.lastName} ({invoice.patient.caseNumber})</dd>
          <dt className="text-muted-foreground">For invoice</dt><dd>{invoice.invoiceNumber}</dd>
          <dt className="text-muted-foreground">Method</dt><dd>{PAYMENT_METHOD_LABEL[payment.method]}{payment.reference ? ` · ${payment.reference}` : ""}</dd>
          <dt className="text-muted-foreground">Amount</dt><dd className="text-lg font-bold">{money(payment.amount, invoice.currency)}</dd>
        </dl>
        <p className="border-t pt-3 text-xs text-muted-foreground">Thank you. Keep this receipt for your records.</p>
      </article>
    </div>
  );
}
