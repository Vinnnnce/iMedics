import { formatMoney, toMinor } from "./money";
import type { InvoiceStatus } from "./invoice";

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  DRAFT: "Draft",
  ISSUED: "Unpaid",
  PARTIALLY_PAID: "Part paid",
  PAID: "Paid",
  VOID: "Void",
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: "Cash", POS: "POS terminal", BANK_TRANSFER: "Bank transfer", CARD: "Card", INSURANCE: "Insurance", OTHER: "Other",
};

type Money = { toString(): string };

/** Display a database money column (naira, two decimals). */
export const money = (value: Money, currency = "NGN") => formatMoney(toMinor(value), currency);

/** What the patient still owes on an issued invoice. */
export function balanceMinor(inv: { status: string; total: Money; amountPaid: Money; amountRefunded: Money }): number {
  if (inv.status === "DRAFT" || inv.status === "VOID") return 0;
  return Math.max(0, toMinor(inv.total) - (toMinor(inv.amountPaid) - toMinor(inv.amountRefunded)));
}
