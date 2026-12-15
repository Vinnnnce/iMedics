import { describe, expect, it } from "vitest";
import { orderedPair, validateDecision } from "./duplicate-review";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("duplicate review rules", () => {
  it("stores a pair once, whichever way round it is given", () => {
    expect(orderedPair(A, B)).toEqual([A, B]);
    expect(orderedPair(B, A)).toEqual([A, B]);
  });
  it("refuses a patient paired with itself", () => {
    expect(() => orderedPair(A, A)).toThrow();
  });
  it("a confirmed duplicate must name one of the two records and explain why", () => {
    validateDecision([A, B], { decision: "CONFIRMED_DUPLICATE", survivorPatientId: A, note: "Same DOB, phone and identity number" });
    expect(() => validateDecision([A, B], { decision: "CONFIRMED_DUPLICATE", survivorPatientId: "33333333-3333-4333-8333-333333333333", note: "Same person, verified" })).toThrow();
    expect(() => validateDecision([A, B], { decision: "CONFIRMED_DUPLICATE", survivorPatientId: A, note: "same" })).toThrow();
  });
  it("ruling a pair NOT_DUPLICATE needs no extra detail", () => {
    validateDecision([A, B], { decision: "NOT_DUPLICATE" });
  });
});
