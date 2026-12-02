import { describe, expect, it } from "vitest";
import { averageLengthOfStayDays, ageYears, nextBedState, occupancy, placementViolations, BED_ACTIONS, BED_STATES, type BedAction, type BedState } from "./beds";

describe("nextBedState", () => {
  const ok = (from: BedState, action: BedAction) => { const t = nextBedState(from, action); return t.ok ? t.to : t.message; };
  it("walks the normal lifecycle", () => {
    expect(ok("AVAILABLE", "RESERVE")).toBe("RESERVED");
    expect(ok("RESERVED", "OCCUPY")).toBe("OCCUPIED");
    expect(ok("OCCUPIED", "RELEASE")).toBe("CLEANING");
    expect(ok("CLEANING", "MARK_CLEANED")).toBe("AVAILABLE");
    expect(ok("RESERVED", "CANCEL_RESERVATION")).toBe("AVAILABLE");
  });
  it("prevents double occupancy and placement on unusable beds", () => {
    expect(ok("OCCUPIED", "OCCUPY")).toBe("Bed is already occupied");
    for (const s of ["CLEANING", "BLOCKED", "MAINTENANCE", "ISOLATION", "OUT_OF_SERVICE"] as const) expect(ok(s, "OCCUPY")).toBe(`Bed is ${s}`);
    expect(ok("OCCUPIED", "RESERVE")).toContain("not AVAILABLE");
  });
  it("never blocks an occupied bed but blocks any free state", () => {
    for (const a of ["BLOCK", "BLOCK_MAINTENANCE", "BLOCK_ISOLATION", "OUT_OF_SERVICE"] as const) expect(ok("OCCUPIED", a)).toBe("Bed is occupied");
    expect(ok("CLEANING", "BLOCK_MAINTENANCE")).toBe("MAINTENANCE");
    expect(ok("AVAILABLE", "OUT_OF_SERVICE")).toBe("OUT_OF_SERVICE");
  });
  it("unblocks only blocked beds", () => {
    for (const s of ["BLOCKED", "MAINTENANCE", "ISOLATION", "OUT_OF_SERVICE"] as const) expect(ok(s, "UNBLOCK")).toBe("AVAILABLE");
    expect(ok("AVAILABLE", "UNBLOCK")).toBe("Bed is not blocked");
  });
  it("every state/action pair yields a defined result", () => {
    for (const s of BED_STATES) for (const a of BED_ACTIONS) expect(typeof nextBedState(s, a).ok).toBe("boolean");
  });
});

describe("placementViolations", () => {
  const ward = { status: "ACTIVE", genderPolicy: "MIXED" as string | null };
  it("accepts a suitable placement", () => expect(placementViolations({ gender: "FEMALE", ageYears: 40 }, ward, { status: "AVAILABLE" })).toEqual([]));
  it("applies gender, paediatric and age policies", () => {
    expect(placementViolations({ gender: "MALE" }, { ...ward, genderPolicy: "FEMALE" }, {})).toEqual(["Ward admits female patients only"]);
    expect(placementViolations({ ageYears: 30 }, { ...ward, genderPolicy: "PEDIATRIC" }, {})).toEqual(["Ward admits paediatric patients only"]);
    expect(placementViolations({ ageYears: 12 }, { ...ward, minAge: 16 }, {})[0]).toContain("younger");
    expect(placementViolations({ ageYears: 90 }, { ...ward, maxAge: 80 }, {})[0]).toContain("older");
  });
  it("requires isolation capability and bed capabilities, and a usable ward", () => {
    expect(placementViolations({ needsIsolation: true }, { ...ward, isolationCapable: false }, {})).toHaveLength(1);
    expect(placementViolations({ needsIsolation: true }, { ...ward, isolationCapable: true }, {})).toEqual([]);
    expect(placementViolations({ requiredCapabilities: ["oxygen", "monitor"] }, ward, { capabilities: ["OXYGEN"] })).toEqual(["Bed lacks required capability: monitor"]);
    expect(placementViolations({}, { ...ward, status: "CLOSED" }, {})).toEqual(["Ward is closed"]);
  });
  it("does not guess when gender or age is unknown", () => expect(placementViolations({}, { ...ward, genderPolicy: "MALE", minAge: 18 }, {})).toEqual([]));
});

describe("metrics", () => {
  it("computes occupancy excluding blocked beds", () => {
    const o = occupancy([{ status: "OCCUPIED" }, { status: "OCCUPIED" }, { status: "AVAILABLE" }, { status: "MAINTENANCE" }, { status: "CLEANING" }]);
    expect(o).toMatchObject({ total: 5, occupied: 2, available: 1, cleaning: 1, blocked: 1, occupancyRate: 50 });
    expect(occupancy([{ status: "BLOCKED" }]).occupancyRate).toBeNull();
    expect(occupancy([]).occupancyRate).toBeNull();
  });
  it("averages completed stays only", () => {
    const d = (s: string) => new Date(s);
    expect(averageLengthOfStayDays([{ admittedAt: d("2026-01-01"), endedAt: d("2026-01-03") }, { admittedAt: d("2026-01-01"), endedAt: d("2026-01-05") }, { admittedAt: d("2026-01-01"), endedAt: null }])).toBe(3);
    expect(averageLengthOfStayDays([])).toBeNull();
  });
  it("computes age at a date", () => expect(ageYears(new Date("2000-06-15"), new Date("2026-06-14"))).toBe(25));
});
