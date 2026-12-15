import { requireHisPage } from "@/lib/his/page";
import { InvoiceForm } from "@/components/billing/invoice-form";

export default async function NewInvoicePage() {
  await requireHisPage("TAKE_PAYMENTS");
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">New invoice</h1>
        <p className="mt-1 text-sm text-muted-foreground">Saved as a draft first. Lines cannot change once the invoice is issued.</p>
      </div>
      <InvoiceForm />
    </div>
  );
}
