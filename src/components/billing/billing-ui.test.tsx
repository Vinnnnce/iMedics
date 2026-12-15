import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));

import { InvoiceActions, type PaymentOption } from "./invoice-actions";
import { InvoiceForm } from "./invoice-form";

const payments: PaymentOption[] = [{ id: "p1", receiptNumber: "RCT-2026-000001", refundable: "40.00", label: "RCT-2026-000001 · ₦40.00" }];
const render = (props: Partial<React.ComponentProps<typeof InvoiceActions>>) =>
  renderToString(<InvoiceActions invoiceId="i1" status="ISSUED" balance="60.00" payments={[]} canRefund={false} netPaid="0.00" {...props} />);

describe("invoice actions: who can do what, by invoice state", () => {
  it("a draft can be issued or discarded, and takes no money", () => {
    const html = render({ status: "DRAFT", balance: "0.00" });
    expect(html).toContain("Issue invoice");
    expect(html).toContain('aria-label="Discard this draft"');
    expect(html).not.toContain('aria-label="Record a payment"');
  });

  it("an unpaid invoice takes a payment; a cashier cannot refund or void it", () => {
    const html = render({ status: "ISSUED", canRefund: false });
    expect(html).toContain('aria-label="Record a payment"');
    expect(html).toContain('value="60.00"'); // pre-filled with what is owed
    expect(html).not.toContain('aria-label="Refund a payment"');
    expect(html).not.toContain('aria-label="Void this invoice"');
  });

  it("finance staff can void an unpaid issued invoice", () => {
    const html = render({ status: "ISSUED", canRefund: true, netPaid: "0.00" });
    expect(html).toContain('aria-label="Void this invoice"');
  });

  it("an invoice holding money cannot be voided, but finance staff can refund it", () => {
    const html = render({ status: "PARTIALLY_PAID", canRefund: true, netPaid: "40.00", payments });
    expect(html).toContain('aria-label="Refund a payment"');
    expect(html).not.toContain('aria-label="Void this invoice"');
  });

  it("a refund needs the finance permission and something refundable", () => {
    expect(render({ status: "PARTIALLY_PAID", canRefund: false, netPaid: "40.00", payments })).not.toContain('aria-label="Refund a payment"');
    expect(render({ status: "PAID", canRefund: true, balance: "0.00", netPaid: "100.00", payments: [{ ...payments[0], refundable: "0.00" }] })).not.toContain('aria-label="Refund a payment"');
  });

  it("a paid or void invoice offers no payment form", () => {
    expect(render({ status: "PAID", balance: "0.00", netPaid: "100.00" })).not.toContain('aria-label="Record a payment"');
    const voided = render({ status: "VOID", balance: "0.00" });
    expect(voided).not.toContain("<form");
  });

  it("every control hides when printing", () => expect(render({})).toContain("print:hidden"));
});

describe("new invoice form", () => {
  it("cannot be saved until a patient is chosen, and says who can be billed", () => {
    const html = renderToString(<InvoiceForm />);
    expect(html).toContain("Search by name or case number");
    expect(html).toContain("Only patients already seen at this facility can be billed");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*(<[^>]*>)*[^<]*Save draft/);
  });
});
