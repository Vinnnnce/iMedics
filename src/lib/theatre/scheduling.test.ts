import { describe, expect, it } from "vitest";
import { canTransition, detectConflicts, safetyBlockers, type OverlapCandidate } from "./scheduling";

const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 3, hour, minute));

const candidate = (overrides: Partial<OverlapCandidate> = {}): OverlapCandidate => ({
  id: "op-1",
  operationNumber: "OT-20261203-0001",
  name: "Appendicectomy",
  theatreId: "theatre-1",
  theatreName: "Theatre 1",
  scheduledStart: at(9),
  expectedEnd: at(10, 30),
  staffIds: ["surgeon-1"],
  equipment: ["laparoscope"],
  urgency: "ELECTIVE",
  ...overrides,
});

describe("operation status transitions", () => {
  it("allows the documented forward path", () => {
    expect(canTransition("SCHEDULED", "CONFIRMED")).toBe(true);
    expect(canTransition("PATIENT_PREP", "IN_THEATRE")).toBe(true);
    expect(canTransition("IN_PROGRESS", "COMPLETED")).toBe(true);
    expect(canTransition("POSTPONED", "SCHEDULED")).toBe(true);
  });

  it("refuses to move backwards or out of terminal states", () => {
    expect(canTransition("IN_THEATRE", "SCHEDULED")).toBe(false);
    expect(canTransition("COMPLETED", "IN_PROGRESS")).toBe(false);
    expect(canTransition("CANCELLED", "SCHEDULED")).toBe(false);
  });
});

describe("detectConflicts", () => {
  it("flags a theatre double booking", () => {
    const conflicts = detectConflicts({
      theatreId: "theatre-1", start: at(9, 30), end: at(11), staffIds: [], candidates: [candidate()],
    });
    expect(conflicts.map((c) => c.type)).toContain("ROOM");
    expect(conflicts.every((c) => c.severity === "WARNING")).toBe(true);
  });

  it("flags a surgeon who is already operating", () => {
    const conflicts = detectConflicts({
      theatreId: "theatre-2", start: at(9, 15), end: at(10), staffIds: ["surgeon-1"], candidates: [candidate()],
    });
    expect(conflicts.some((c) => c.type === "OVERLAP")).toBe(true);
  });

  it("ignores cases that do not overlap, the excluded operation, and unrelated staff", () => {
    expect(detectConflicts({ theatreId: "theatre-1", start: at(12), end: at(13), staffIds: ["surgeon-1"], candidates: [candidate()] })).toHaveLength(0);
    expect(detectConflicts({ theatreId: "theatre-1", start: at(9), end: at(10), staffIds: ["surgeon-1"], excludeOperationId: "op-1", candidates: [candidate()] })).toHaveLength(0);
    expect(detectConflicts({ theatreId: "theatre-2", start: at(9), end: at(10), staffIds: ["surgeon-9"], equipment: [], candidates: [candidate()] })).toHaveLength(0);
  });

  it("flags shared equipment held by another theatre", () => {
    const conflicts = detectConflicts({
      theatreId: "theatre-2", start: at(9, 15), end: at(10), staffIds: [], equipment: ["Laparoscope"], candidates: [candidate()],
    });
    expect(conflicts.some((c) => c.type === "EQUIPMENT")).toBe(true);
  });
});

describe("safetyBlockers", () => {
  const baseline = {
    consentStatus: "OBTAINED",
    preopAssessmentStatus: "CLEARED",
    transfusionRequired: false,
    bloodBankConfirmed: false,
    bloodUnitsRequested: 0,
    bloodUnitsCrossmatched: 0,
    bloodGroup: "O",
    urgency: "ELECTIVE" as const,
  };

  it("passes a fully prepared elective case", () => {
    expect(safetyBlockers(baseline)).toHaveLength(0);
  });

  it("blocks missing consent and an uncleared preoperative assessment", () => {
    const blockers = safetyBlockers({ ...baseline, consentStatus: "PENDING", preopAssessmentStatus: "PENDING" });
    expect(blockers).toHaveLength(2);
  });

  it("accepts an emergency exception for consent", () => {
    expect(safetyBlockers({ ...baseline, consentStatus: "EMERGENCY_EXCEPTION", urgency: "EMERGENCY" })).toHaveLength(0);
  });

  it("blocks a transfusion plan without blood group, confirmation or crossmatch", () => {
    const blockers = safetyBlockers({
      ...baseline, transfusionRequired: true, bloodGroup: null, bloodBankConfirmed: false,
      bloodUnitsRequested: 3, bloodUnitsCrossmatched: 1,
    });
    expect(blockers).toHaveLength(3);
  });
});
