import { describe, expect, it } from "vitest";
import { canMoveShift, checkAssignment, credentialProblem, overlaps, staffingBoard } from "./staffing";

const at = new Date("2026-11-30T10:00:00Z");
const shift = { status: "ACTIVE", startsAt: new Date("2026-11-30T07:00:00Z"), endsAt: new Date("2026-11-30T19:00:00Z"), wardId: "w1" };
const licence = [{ type: "NURSING_LICENCE", verificationStatus: "VERIFIED", expiryDate: new Date("2027-06-01") }];
const base = {
  nurse: { status: "ACTIVE", facilityRole: "NURSE" }, shift, bedWardId: "w1", credentials: licence, existing: [] as { admissionId: string; acuity: number | null }[],
  admissionId: "a1", acuity: null as number | null, policy: null as null | { maxPatientsPerNurse: number; highAcuityThreshold: number | null; maxHighAcuityPerNurse: number | null }, at,
};

describe("shift rules", () => {
  it("detects overlap but not back-to-back shifts", () => {
    const a = { startsAt: new Date("2026-11-30T07:00:00Z"), endsAt: new Date("2026-11-30T15:00:00Z") };
    expect(overlaps(a, { startsAt: new Date("2026-11-30T14:00:00Z"), endsAt: new Date("2026-11-30T22:00:00Z") })).toBe(true);
    expect(overlaps(a, { startsAt: new Date("2026-11-30T15:00:00Z"), endsAt: new Date("2026-11-30T23:00:00Z") })).toBe(false);
  });
  it("only allows sensible shift transitions", () => {
    expect(canMoveShift("SCHEDULED", "ACTIVE")).toBe(true);
    expect(canMoveShift("COMPLETED", "ACTIVE")).toBe(false);
    expect(canMoveShift("CANCELLED", "SCHEDULED")).toBe(false);
  });
});

describe("credentialProblem", () => {
  it("accepts a verified unexpired licence", () => expect(credentialProblem(licence, at)).toBeNull());
  it("explains why a licence does not qualify", () => {
    expect(credentialProblem([], at)).toBe("No nursing licence on file");
    expect(credentialProblem([{ ...licence[0], verificationStatus: "PENDING_VERIFICATION" }], at)).toBe("Nursing licence is not verified");
    expect(credentialProblem([{ ...licence[0], expiryDate: new Date("2026-11-30T12:00:00Z") }], shift.endsAt)).toBe("Nursing licence is expired at the time of the shift");
    expect(credentialProblem([{ type: "TRAINING_CERTIFICATE", verificationStatus: "VERIFIED", expiryDate: null }], at)).toBe("No nursing licence on file");
  });
});

describe("checkAssignment", () => {
  it("allows a valid assignment", () => expect(checkAssignment(base)).toEqual({ blockers: [], warnings: [] }));
  it("blocks inactive, non-nursing, cancelled-shift, uncredentialed and duplicate assignments", () => {
    expect(checkAssignment({ ...base, nurse: { status: "SUSPENDED", facilityRole: "NURSE" } }).blockers).toContain("Nurse is not an active staff member");
    expect(checkAssignment({ ...base, nurse: { status: "ACTIVE", facilityRole: "RECEPTIONIST" } }).blockers).toContain("Staff member does not hold a nursing role");
    expect(checkAssignment({ ...base, shift: { ...shift, status: "CANCELLED" } }).blockers).toContain("Shift is cancelled");
    expect(checkAssignment({ ...base, credentials: [] }).blockers).toContain("No nursing licence on file");
    expect(checkAssignment({ ...base, existing: [{ admissionId: "a1", acuity: null }] }).blockers).toContain("Patient is already assigned to this nurse for this shift");
  });
  it("warns, not blocks, on ward mismatch and approved-policy limits", () => {
    const policy = { maxPatientsPerNurse: 2, highAcuityThreshold: 3, maxHighAcuityPerNurse: 1 };
    const r = checkAssignment({ ...base, bedWardId: "w2", policy, existing: [{ admissionId: "x", acuity: 3 }, { admissionId: "y", acuity: 1 }], acuity: 3 });
    expect(r.blockers).toEqual([]);
    expect(r.warnings).toHaveLength(3);
  });
  it("applies no ratio when the hospital has not approved a policy", () => {
    const existing = Array.from({ length: 12 }, (_, i) => ({ admissionId: `p${i}`, acuity: 4 }));
    expect(checkAssignment({ ...base, existing }).warnings).toEqual([]);
  });
});

describe("staffingBoard", () => {
  const policy = { maxPatientsPerNurse: 2, minNursesPerShift: 2, highAcuityThreshold: 3, maxHighAcuityPerNurse: 1 };
  const nurses = [{ staffId: "n1", name: "Ada", shiftId: "s1", patients: [{ admissionId: "a", acuity: 3 }, { admissionId: "b", acuity: 4 }, { admissionId: "c", acuity: null }] }];
  it("flags understaffing, overload, unassigned patients and overdue tasks against the approved policy only", () => {
    const board = staffingBoard({ patients: [{ admissionId: "a", acuity: 3 }, { admissionId: "b", acuity: 4 }, { admissionId: "c", acuity: null }, { admissionId: "d", acuity: null }], nurses, policy, overdueTasks: 2 });
    const codes = board.alerts.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(["BELOW_MIN_NURSES", "OVER_MAX_PATIENTS", "OVER_MAX_HIGH_ACUITY", "CENSUS_EXCEEDS_CAPACITY", "UNASSIGNED_PATIENTS", "OVERDUE_TASKS"]));
    expect(board.unassigned).toEqual(["d"]);
    expect(board.advisory).toMatch(/not legal staffing rules/);
  });
  it("reports no ratio checks without a policy, and marks an unstaffed ward urgent", () => {
    expect(staffingBoard({ patients: [{ admissionId: "a", acuity: null }], nurses: [], policy: null, overdueTasks: 0 }).alerts.map((a) => a.code)).toEqual(["NO_POLICY", "UNASSIGNED_PATIENTS"]);
    expect(staffingBoard({ patients: [{ admissionId: "a", acuity: null }], nurses: [], policy: { ...policy, minNursesPerShift: 1 }, overdueTasks: 0 }).alerts[0]).toMatchObject({ code: "BELOW_MIN_NURSES", severity: "URGENT" });
  });
  it("surfaces credential expiry", () => {
    const b = staffingBoard({ patients: [], nurses: [], policy: null, overdueTasks: 0, credentialsExpiringDays: [{ staffId: "n", name: "Bo", daysLeft: 12 }, { staffId: "m", name: "Cy", daysLeft: -1 }] });
    expect(b.alerts.filter((a) => a.code === "CREDENTIAL_EXPIRING").map((a) => a.severity)).toEqual(["INFO", "URGENT"]);
  });
});
