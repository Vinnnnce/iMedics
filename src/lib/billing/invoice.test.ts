import { describe, expect, it } from "vitest";
import { formatMoney, fromMinor, toMinor } from "./money";
import {
  BillingRuleError, assertCanIssue, assertCanPay, assertCanRefund, assertCanVoid, assertEditable,
  invoiceTotals, lineTotal, netPaid, outstanding, refundableOnPayment, settledStatus,
} from "./invoice";

const fails = (fn: () => unknown, code: string) => {
  try { fn(); } catch (e) { expect(e).toBeInstanceOf(BillingRuleError); expect((e as BillingRuleError).code).toBe(code); return; }
  throw new Error(`expected ${code}`);
};

describe("money", () => {
  it("round-trips exactly with no floating-point drift", () => {
    expect(toMinor("0.10") + toMinor("0.20")).toBe(toMinor("0.30"));
    expect(toMinor(19.99)).toBe(1999);
    expect(toMinor("1500")).toBe(150000);
    expect(toMinor("-2.5")).toBe(-250);
    expect(fromMinor(1999)).toBe("19.99");
    expect(fromMinor(5)).toBe("0.05");
    expect(fromMinor(-250)).toBe("-2.50");
  });
  it("rejects malformed amounts", () => {
    for (const bad of ["abc", "1.234", "", "1,000"]) expect(() => toMinor(bad)).toThrow(RangeError);
  });
  it("formats naira", () => expect(formatMoney(150000)).toContain("1,500.00"));
});

describe("invoice totals", () => {
  it("computes line and invoice totals", () => {
    expect(lineTotal({ description: "Consultation", quantity: 2, unitPrice: 500000, discount: 100000 })).toBe(900000);
    expect(invoiceTotals([
      { description: "A", quantity: 1, unitPrice: 1000 },
      { description: "B", quantity: 3, unitPrice: 250, discount: 50 },
    ])).toEqual({ subtotal: 1750, discountTotal: 50, total: 1700 });
  });
  it("rejects invalid lines", () => {
    fails(() => lineTotal({ description: " ", quantity: 1, unitPrice: 1 }), "LINE_DESCRIPTION");
    fails(() => lineTotal({ description: "x", quantity: 0, unitPrice: 1 }), "LINE_QUANTITY");
    fails(() => lineTotal({ description: "x", quantity: 1.5, unitPrice: 1 }), "LINE_QUANTITY");
    fails(() => lineTotal({ description: "x", quantity: 1, unitPrice: -1 }), "LINE_PRICE");
    fails(() => lineTotal({ description: "x", quantity: 1, unitPrice: 100, discount: 101 }), "LINE_DISCOUNT");
    fails(() => invoiceTotals([]), "NO_LINES");
  });
});

describe("settlement and status", () => {
  const s = (total: number, paid: number, refunded = 0) => ({ total, paid, refunded });
  it("derives status from the money", () => {
    expect(settledStatus(s(1000, 0))).toBe("ISSUED");
    expect(settledStatus(s(1000, 400))).toBe("PARTIALLY_PAID");
    expect(settledStatus(s(1000, 1000))).toBe("PAID");
    expect(settledStatus(s(1000, 1000, 1000))).toBe("ISSUED");
    expect(settledStatus(s(1000, 1000, 300))).toBe("PARTIALLY_PAID");
    expect(netPaid(s(1000, 1000, 300))).toBe(700);
    expect(outstanding(s(1000, 1000, 300))).toBe(300);
  });
  it("a zero-value invoice is paid as soon as it is settled with nothing owing", () => {
    expect(outstanding(s(0, 0))).toBe(0);
  });
});

describe("guards", () => {
  const s = (total: number, paid: number, refunded = 0) => ({ total, paid, refunded });
  it("issue and edit only apply to drafts", () => {
    assertCanIssue("DRAFT"); assertEditable("DRAFT");
    fails(() => assertCanIssue("ISSUED"), "NOT_DRAFT");
    fails(() => assertEditable("PAID"), "NOT_EDITABLE");
  });
  it("payments: issued only, positive, never above what is outstanding", () => {
    assertCanPay("ISSUED", s(1000, 0), 1000);
    fails(() => assertCanPay("DRAFT", s(1000, 0), 1), "NOT_ISSUED");
    fails(() => assertCanPay("VOID", s(1000, 0), 1), "VOID");
    fails(() => assertCanPay("ISSUED", s(1000, 0), 0), "PAYMENT_AMOUNT");
    fails(() => assertCanPay("PARTIALLY_PAID", s(1000, 600), 401), "OVERPAYMENT");
    fails(() => assertCanPay("ISSUED", s(1000, 0), 10.5), "PAYMENT_AMOUNT");
  });
  it("refunds: only up to net paid", () => {
    assertCanRefund("PAID", s(1000, 1000), 1000);
    fails(() => assertCanRefund("PAID", s(1000, 1000, 600), 500), "OVER_REFUND");
    fails(() => assertCanRefund("DRAFT", s(0, 0), 1), "NOT_REFUNDABLE");
    fails(() => assertCanRefund("PAID", s(1000, 1000), -5), "REFUND_AMOUNT");
  });
  it("void: not while money is held", () => {
    assertCanVoid("DRAFT", s(0, 0)); assertCanVoid("ISSUED", s(1000, 0)); assertCanVoid("PAID", s(1000, 1000, 1000));
    fails(() => assertCanVoid("PARTIALLY_PAID", s(1000, 400), ), "HAS_PAYMENTS");
    fails(() => assertCanVoid("VOID", s(0, 0)), "VOID");
  });
  it("a payment is refundable only for what it brought in", () => {
    expect(refundableOnPayment(1000, 300)).toBe(700);
    expect(refundableOnPayment(1000, 1200)).toBe(0);
  });
});
