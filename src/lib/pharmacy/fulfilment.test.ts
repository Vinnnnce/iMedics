import { describe, expect, it } from "vitest";
import {
  dedupeAlerts, describeAlert, assertAlertsAcknowledged, assertCanCancel, assertCanCounsel, assertCanDispense, assertCanReject, assertCanVerify, assertControlledApproval,
  assertPrescriptionFillable, isHandedOver, remaining, statusAfterDispense, validateSubstitution,
} from "./fulfilment";

const status = (e: unknown) => (e as { status: number }).status;
const fails = (fn: () => unknown, code: number) => { try { fn(); } catch (e) { expect(status(e)).toBe(code); return; } throw new Error(`expected ${code}`); };
const now = new Date("2026-12-05T10:00:00Z");
const line = (p: number, d = 0) => ({ quantityPrescribed: p, quantityDispensed: d });

describe("prescription can be sent", () => {
  it("only while active and unexpired", () => {
    assertPrescriptionFillable({ status: "ACTIVE", validUntil: null }, now);
    assertPrescriptionFillable({ status: "ACTIVE", validUntil: new Date("2027-01-01") }, now);
    fails(() => assertPrescriptionFillable({ status: "DISCONTINUED", validUntil: null }, now), 409);
    fails(() => assertPrescriptionFillable({ status: "EXPIRED", validUntil: null }, now), 409);
    fails(() => assertPrescriptionFillable({ status: "ACTIVE", validUntil: new Date("2026-12-01") }, now), 409);
  });
});

describe("status follows the stock actually handed over", () => {
  it("nothing, some, all", () => {
    expect(statusAfterDispense([line(10), line(5)])).toBe("VERIFIED");
    expect(statusAfterDispense([line(10, 4), line(5)])).toBe("PARTIALLY_DISPENSED");
    expect(statusAfterDispense([line(10, 10), line(5, 5)])).toBe("DISPENSED");
  });
  it("a line with no stated quantity does not block completion of the others, nor count as dispensed", () => {
    expect(statusAfterDispense([line(10, 10), line(0)])).toBe("DISPENSED");
    expect(statusAfterDispense([line(0)])).toBe("VERIFIED");
  });
  it("remaining never goes negative", () => expect(remaining(line(5, 9))).toBe(0));
});

describe("dispensing guards", () => {
  it("needs the pharmacist's check first, and a sensible quantity", () => {
    assertCanDispense("VERIFIED", line(10), 10);
    assertCanDispense("PARTIALLY_DISPENSED", line(10, 4), 6);
    fails(() => assertCanDispense("REQUESTED", line(10), 1), 409);
    fails(() => assertCanDispense("REJECTED", line(10), 1), 409);
    fails(() => assertCanDispense("DISPENSED", line(10, 10), 1), 409);
    fails(() => assertCanDispense("VERIFIED", line(10), 0), 400);
    fails(() => assertCanDispense("VERIFIED", line(10), 2.5), 400);
    fails(() => assertCanDispense("VERIFIED", line(10, 4), 7), 409);
    fails(() => assertCanDispense("VERIFIED", line(0), 1), 409);
  });
  it("verify, reject and cancel only in the right states", () => {
    assertCanVerify("REQUESTED"); fails(() => assertCanVerify("VERIFIED"), 409);
    assertCanReject("REQUESTED", false); assertCanReject("VERIFIED", false);
    fails(() => assertCanReject("PARTIALLY_DISPENSED", true), 409);
    fails(() => assertCanReject("DISPENSED", true), 409);
    assertCanCancel("REQUESTED"); fails(() => assertCanCancel("VERIFIED"), 409);
  });
});

describe("substitution", () => {
  it("must differ, be explained", () => {
    validateSubstitution("Amoxicillin 500mg", { substituteName: "Amoxil 500mg", reason: "Out of stock, same strength" });
    fails(() => validateSubstitution("Amoxicillin", { substituteName: " amoxicillin ", reason: "same thing" }), 400);
    fails(() => validateSubstitution("Amoxicillin", { substituteName: "Amoxil", reason: "no" }), 400);
    fails(() => validateSubstitution("Amoxicillin", { substituteName: "  ", reason: "stock out" }), 400);
  });
});

describe("controlled medicines", () => {
  it("need a different, authorised second person", () => {
    assertControlledApproval({ controlled: false, dispenserId: "a" });
    assertControlledApproval({ controlled: false, dispenserId: "a", secondApproverAuthorised: false });
    assertControlledApproval({ controlled: true, dispenserId: "a", secondApproverId: "b", secondApproverAuthorised: true });
    fails(() => assertControlledApproval({ controlled: true, dispenserId: "a", secondApproverAuthorised: false }), 403);
    fails(() => assertControlledApproval({ controlled: true, dispenserId: "a", secondApproverId: "a", secondApproverAuthorised: true }), 403);
    fails(() => assertControlledApproval({ controlled: true, dispenserId: "a", secondApproverId: "b", secondApproverAuthorised: false }), 403);
  });
});

describe("safety alerts", () => {
  it("no alerts, nothing to confirm", () => assertAlertsAcknowledged([], false));
  it("alerts must be acknowledged with a reason", () => {
    fails(() => assertAlertsAcknowledged([{ kind: "ALLERGY" }], false), 409);
    fails(() => assertAlertsAcknowledged([{ kind: "ALLERGY" }], true), 400);
    fails(() => assertAlertsAcknowledged([{ kind: "ALLERGY" }], true, "ok"), 400);
    assertAlertsAcknowledged([{ kind: "ALLERGY" }], true, "Prescriber confirmed tolerance; patient counselled");
  });
});

describe("handover", () => {
  it("is complete only when dispensed, counselled and acknowledged", () => {
    const t = new Date();
    expect(isHandedOver({ status: "DISPENSED", counselledAt: t, patientAcknowledgedAt: t })).toBe(true);
    expect(isHandedOver({ status: "DISPENSED", counselledAt: t, patientAcknowledgedAt: null })).toBe(false);
    expect(isHandedOver({ status: "PARTIALLY_DISPENSED", counselledAt: t, patientAcknowledgedAt: t })).toBe(false);
    assertCanCounsel("DISPENSED"); assertCanCounsel("PARTIALLY_DISPENSED"); fails(() => assertCanCounsel("VERIFIED"), 409);
  });
});

describe("alert wording", () => {
  it("describes allergies and interactions in plain language", () => {
    expect(describeAlert({ kind: "ALLERGY", allergen: "penicillin" })).toBe("Recorded allergy to penicillin");
    expect(describeAlert({ kind: "INTERACTION", severity: "CRITICAL", between: ["Warfarin", "Aspirin"], description: "Bleeding risk" }))
      .toBe("CRITICAL interaction between Warfarin and Aspirin: Bleeding risk");
  });
  it("shows an interacting pair once, whichever medicine raised it", () => {
    const a = { kind: "INTERACTION" as const, severity: "CRITICAL", between: ["Warfarin", "Aspirin"] as [string, string], description: "x" };
    const b = { ...a, between: ["aspirin", "warfarin"] as [string, string] };
    expect(dedupeAlerts([a, b, { kind: "ALLERGY", allergen: "Penicillin" }, { kind: "ALLERGY", allergen: "penicillin" }])).toHaveLength(2);
  });
});
