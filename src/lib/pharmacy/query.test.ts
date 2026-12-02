import { describe, expect, it } from "vitest";
import { parseInventoryQuestion, SUPPORTED_QUESTIONS } from "./query";

describe("parseInventoryQuestion", () => {
  it.each([
    ["Which medicines are low in stock?", { type: "LOW_STOCK" }],
    ["what expires in the next 2 weeks", { type: "EXPIRING", days: 14 }],
    ["What expires in the next 60 days?", { type: "EXPIRING", days: 60 }],
    ["Which batches have expired?", { type: "EXPIRED" }],
    ["How much amoxicillin do we have?", { type: "STOCK_OF", name: "amoxicillin" }],
    ["What were the most dispensed medicines in the last 30 days?", { type: "TOP_DISPENSED", days: 30 }],
    ["Which medicines are at risk of running out?", { type: "STOCKOUT_RISK" }],
    ["What is the total stock value?", { type: "VALUE" }],
  ])("understands %s", (q, intent) => expect(parseInventoryQuestion(q)).toEqual(intent));
  it("covers every advertised example", () => { for (const q of SUPPORTED_QUESTIONS) expect(parseInventoryQuestion(q).type).not.toBe("UNKNOWN"); });
  it("does not guess at unsupported or hostile input", () => {
    for (const q of ["", "delete everything", "'; DROP TABLE users; --", "x".repeat(400), "what is the weather"]) expect(parseInventoryQuestion(q).type).toBe("UNKNOWN");
  });
  it("caps absurd windows", () => expect(parseInventoryQuestion("what expires in 900 days")).toEqual({ type: "EXPIRING", days: 365 }));
});
