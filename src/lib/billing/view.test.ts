import { describe, expect, it } from "vitest";
import { balanceMinor, money } from "./view";

describe("billing view helpers", () => {
  it("formats database money as naira", () => expect(money("1500.50")).toContain("1,500.50"));
  it("balance is what is still owed, and refunds reopen it", () => {
    expect(balanceMinor({ status: "ISSUED", total: "100.00", amountPaid: "0", amountRefunded: "0" })).toBe(10000);
    expect(balanceMinor({ status: "PARTIALLY_PAID", total: "100.00", amountPaid: "40.00", amountRefunded: "0" })).toBe(6000);
    expect(balanceMinor({ status: "PAID", total: "100.00", amountPaid: "100.00", amountRefunded: "0" })).toBe(0);
    expect(balanceMinor({ status: "PARTIALLY_PAID", total: "100.00", amountPaid: "100.00", amountRefunded: "30.00" })).toBe(3000);
  });
  it("drafts and void invoices owe nothing", () => {
    expect(balanceMinor({ status: "DRAFT", total: "100.00", amountPaid: "0", amountRefunded: "0" })).toBe(0);
    expect(balanceMinor({ status: "VOID", total: "100.00", amountPaid: "0", amountRefunded: "0" })).toBe(0);
  });
});
