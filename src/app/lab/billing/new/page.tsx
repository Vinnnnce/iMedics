import { requireHisPage } from "@/lib/his/page";
import { InvoiceForm } from "@/components/billing/invoice-form";

export default async function NewInvoicePage() {
  await requireHisPage("TAKE_PAYMENTS");
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Facility workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">New invoice</h1>
        <p className="mt-1 text-sm text-muted-foreground">Saved as a draft first. Lines cannot change once the invoice is issued.</p>
      </div>
      <InvoiceForm />
    </div>
  );
}
