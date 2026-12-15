import { type Minor } from "./money";

/**
 * Invoice rules (blueprint §4 "Billing and revenue cycle", Phase 5): estimates → invoices → receipts →
 * refunds, with every figure reconcilable to source events. Pure functions only; persistence and
 * permissions live in service.ts and the routes.
 */
export type InvoiceStatus = "DRAFT" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "VOID";

export class BillingRuleError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "BillingRuleError";
  }
}

export interface LineInput {
  description: string;
  quantity: number;
  unitPrice: Minor;
  /** Absolute discount on the whole line, in minor units. */
  discount?: Minor;
}

export function lineTotal(line: LineInput): Minor {
  if (!line.description.trim()) throw new BillingRuleError("Every line needs a description", "LINE_DESCRIPTION");
  if (!Number.isInteger(line.quantity) || line.quantity < 1) throw new BillingRuleError("Quantity must be a whole number of at least 1", "LINE_QUANTITY");
  if (!Number.isInteger(line.unitPrice) || line.unitPrice < 0) throw new BillingRuleError("Unit price cannot be negative", "LINE_PRICE");
  const discount = line.discount ?? 0;
  if (!Number.isInteger(discount) || discount < 0) throw new BillingRuleError("Discount cannot be negative", "LINE_DISCOUNT");
  const gross = line.quantity * line.unitPrice;
  if (discount > gross) throw new BillingRuleError("Discount cannot exceed the line amount", "LINE_DISCOUNT");
  return gross - discount;
}

export interface InvoiceTotals {
  subtotal: Minor;
  discountTotal: Minor;
  total: Minor;
}

export function invoiceTotals(lines: readonly LineInput[]): InvoiceTotals {
  if (lines.length === 0) throw new BillingRuleError("An invoice needs at least one line", "NO_LINES");
  let subtotal = 0;
  let discountTotal = 0;
  for (const line of lines) {
    lineTotal(line); // validates
    subtotal += line.quantity * line.unitPrice;
    discountTotal += line.discount ?? 0;
  }
  return { subtotal, discountTotal, total: subtotal - discountTotal };
}

export interface Settlement {
  total: Minor;
  paid: Minor;
  refunded: Minor;
}

/** Money the patient has actually left with the facility. */
export const netPaid = (s: Settlement): Minor => s.paid - s.refunded;
export const outstanding = (s: Settlement): Minor => Math.max(0, s.total - netPaid(s));

/** Status of an issued (non-void) invoice, derived from its settlement so it can never drift from the money. */
export function settledStatus(s: Settlement): Exclude<InvoiceStatus, "DRAFT" | "VOID"> {
  const net = netPaid(s);
  if (net <= 0) return "ISSUED";
  return net >= s.total ? "PAID" : "PARTIALLY_PAID";
}

export function assertCanIssue(status: InvoiceStatus) {
  if (status !== "DRAFT") throw new BillingRuleError("Only a draft invoice can be issued", "NOT_DRAFT");
}

export function assertEditable(status: InvoiceStatus) {
  if (status !== "DRAFT") throw new BillingRuleError("An issued invoice cannot be edited; void it and raise a new one", "NOT_EDITABLE");
}

export function assertCanPay(status: InvoiceStatus, s: Settlement, amount: Minor) {
  if (status === "DRAFT") throw new BillingRuleError("Issue the invoice before taking payment", "NOT_ISSUED");
  if (status === "VOID") throw new BillingRuleError("A void invoice cannot take payment", "VOID");
  if (!Number.isInteger(amount) || amount <= 0) throw new BillingRuleError("Payment must be greater than zero", "PAYMENT_AMOUNT");
  if (amount > outstanding(s)) throw new BillingRuleError("Payment exceeds the amount outstanding", "OVERPAYMENT");
}

export function assertCanRefund(status: InvoiceStatus, s: Settlement, amount: Minor) {
  if (status === "DRAFT" || status === "VOID") throw new BillingRuleError("Only an issued invoice can be refunded", "NOT_REFUNDABLE");
  if (!Number.isInteger(amount) || amount <= 0) throw new BillingRuleError("Refund must be greater than zero", "REFUND_AMOUNT");
  if (amount > netPaid(s)) throw new BillingRuleError("Refund exceeds the amount paid", "OVER_REFUND");
}

export function assertCanVoid(status: InvoiceStatus, s: Settlement) {
  if (status === "VOID") throw new BillingRuleError("Invoice is already void", "VOID");
  if (status === "DRAFT") return; // a draft can simply be discarded
  if (netPaid(s) > 0) throw new BillingRuleError("Refund the payments before voiding this invoice", "HAS_PAYMENTS");
}

/** A payment can only be refunded up to what it brought in, less earlier refunds against it. */
export function refundableOnPayment(paymentAmount: Minor, alreadyRefunded: Minor): Minor {
  return Math.max(0, paymentAmount - alreadyRefunded);
}
