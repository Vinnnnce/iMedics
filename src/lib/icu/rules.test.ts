import { describe, expect, it } from "vitest";
import { approvalProblem, canMoveAlert, canMoveIcuAdmission, careTeamRoleProblem, escalationDue, evaluateRules, numericParameters, ruleApplies, snoozeExpired, snoozeProblem, type RuleLike } from "./rules";

const now = new Date("2026-12-01T12:00:00Z");
const at = (min: number) => new Date(now.getTime() - min * 60_000);
const rule = (o: Partial<RuleLike> = {}): RuleLike => ({ id: "r1", version: 2, name: "Low MAP", kind: "THRESHOLD", parameter: "map", comparator: "LT", threshold: 65, secondary: null, windowMinutes: 15, severity: "CRITICAL", status: "APPROVED", snoozeMinutes: null, escalateAfterMinutes: 10, routeRole: null, unitId: null, ...o });

describe("evaluateRules", () => {
  it("ships with no rules, so nothing can fire without governance", () => expect(evaluateRules([], "u1", { map: [{ at: at(1), value: 10 }] }, now, "a1")).toEqual([]));
  it("ignores draft and retired rules and rules for other units", () => {
    const readings = { map: [{ at: at(10), value: 50 }, { at: at(2), value: 50 }] };
    for (const status of ["DRAFT", "RETIRED"]) expect(evaluateRules([rule({ status })], "u1", readings, now, "a1")).toEqual([]);
    expect(evaluateRules([rule({ unitId: "other" })], "u1", readings, now, "a1")).toEqual([]);
    expect(ruleApplies(rule({ unitId: "u1" }), "u1")).toBe(true);
  });
  it("fires a windowed threshold only when every reading in the window breaches", () => {
    const sustained = { map: [{ at: at(12), value: 60 }, { at: at(6), value: 58 }, { at: at(1), value: 62 }] };
    const [alert] = evaluateRules([rule()], "u1", sustained, now, "a1");
    expect(alert).toMatchObject({ severity: "CRITICAL", ruleVersion: 2, dedupeKey: "r1:2:a1" });
    expect(alert.inputs.readings).toHaveLength(3);
    expect(alert.inputs.note).toContain("clinical judgement");
    const spike = { map: [{ at: at(12), value: 80 }, { at: at(6), value: 58 }, { at: at(1), value: 62 }] };
    expect(evaluateRules([rule()], "u1", spike, now, "a1")).toEqual([]);
    expect(evaluateRules([rule()], "u1", { map: [{ at: at(1), value: 50 }] }, now, "a1")).toEqual([]); // one reading is not "sustained"
  });
  it("supports an immediate (no-window) threshold on the latest reading", () => {
    const r = rule({ windowMinutes: null, comparator: "GT", threshold: 39, parameter: "temperature", severity: "WARNING" });
    expect(evaluateRules([r], "u1", { temperature: [{ at: at(30), value: 41 }, { at: at(1), value: 38 }] }, now, "a1")).toEqual([]);
    expect(evaluateRules([r], "u1", { temperature: [{ at: at(1), value: 39.5 }] }, now, "a1")).toHaveLength(1);
  });
  it("detects rising/falling trends over the window", () => {
    const r = rule({ kind: "TREND", comparator: "GT", parameter: "lactate", threshold: 1, windowMinutes: 120, severity: "WARNING" });
    expect(evaluateRules([r], "u1", { lactate: [{ at: at(100), value: 1.5 }, { at: at(5), value: 3 }] }, now, "a1")).toHaveLength(1);
    expect(evaluateRules([r], "u1", { lactate: [{ at: at(100), value: 3 }, { at: at(5), value: 1.5 }] }, now, "a1")).toEqual([]);
    const fall = rule({ kind: "TREND", comparator: "LT", parameter: "urine", threshold: 20, windowMinutes: 60 });
    expect(evaluateRules([fall], "u1", { urine: [{ at: at(50), value: 60 }, { at: at(5), value: 30 }] }, now, "a1")).toHaveLength(1);
  });
  it("flags documentation gaps with a MISSING rule", () => {
    const r = rule({ kind: "MISSING", parameter: "gcs", windowMinutes: 240, severity: "INFO" });
    expect(evaluateRules([r], "u1", { gcs: [{ at: at(300), value: 14 }] }, now, "a1")[0].title).toContain("no reading");
    expect(evaluateRules([r], "u1", { gcs: [{ at: at(30), value: 14 }] }, now, "a1")).toEqual([]);
  });
});

describe("alert lifecycle", () => {
  it("moves through valid states only and never reopens a closed alert", () => {
    expect(canMoveAlert("OPEN", "ACKNOWLEDGED")).toBe(true); expect(canMoveAlert("ESCALATED", "SNOOZED")).toBe(false);
    expect(canMoveAlert("RESOLVED", "OPEN")).toBe(false); expect(canMoveAlert("FALSE_POSITIVE", "ACKNOWLEDGED")).toBe(false);
  });
  it("limits snoozing: never for critical, only if the rule allows, capped", () => {
    expect(snoozeProblem(rule({ snoozeMinutes: 30 }), "CRITICAL", 5)).toContain("cannot be snoozed");
    expect(snoozeProblem(rule({ snoozeMinutes: null }), "WARNING", 5)).toContain("does not allow");
    expect(snoozeProblem(rule({ snoozeMinutes: 30 }), "WARNING", 45)).toContain("limited to 30");
    expect(snoozeProblem(rule({ snoozeMinutes: 30 }), "WARNING", 30)).toBeNull();
  });
  it("escalates only open alerts past the rule's time, and wakes expired snoozes", () => {
    const created = at(11);
    expect(escalationDue({ status: "OPEN", createdAt: created }, rule(), now)).toBe(true);
    expect(escalationDue({ status: "ACKNOWLEDGED", createdAt: created }, rule(), now)).toBe(false);
    expect(escalationDue({ status: "OPEN", createdAt: at(2) }, rule(), now)).toBe(false);
    expect(escalationDue({ status: "OPEN", createdAt: created }, rule({ escalateAfterMinutes: null }), now)).toBe(false);
    expect(snoozeExpired({ status: "SNOOZED", snoozedUntil: at(1) }, now)).toBe(true);
    expect(snoozeExpired({ status: "SNOOZED", snoozedUntil: new Date(now.getTime() + 60_000) }, now)).toBe(false);
  });
});

describe("governance and team rules", () => {
  it("requires a different approver for a draft rule", () => {
    expect(approvalProblem({ status: "DRAFT", createdById: "a" }, "a")).toContain("different person");
    expect(approvalProblem({ status: "DRAFT", createdById: "a" }, "b")).toBeNull();
    expect(approvalProblem({ status: "APPROVED", createdById: "a" }, "b")).toContain("draft");
  });
  it("matches ICU roles to staff roles", () => {
    expect(careTeamRoleProblem("INTENSIVIST", "NURSE")).toContain("physician"); expect(careTeamRoleProblem("INTENSIVIST", "DOCTOR")).toBeNull();
    expect(careTeamRoleProblem("ICU_NURSE", "DOCTOR")).toContain("nurse"); expect(careTeamRoleProblem("PHARMACIST", "PHARMACIST")).toBeNull();
    expect(careTeamRoleProblem("RESPIRATORY_THERAPIST", "RECEPTIONIST")).toBeNull();
  });
  it("controls ICU admission status moves", () => {
    expect(canMoveIcuAdmission("ACTIVE", "STEP_DOWN_PLANNED")).toBe(true); expect(canMoveIcuAdmission("STEP_DOWN_PLANNED", "ACTIVE")).toBe(true);
    expect(canMoveIcuAdmission("ACTIVE", "DECEASED")).toBe(true); expect(canMoveIcuAdmission("DISCHARGED", "ACTIVE")).toBe(false);
  });
  it("extracts only finite numbers from entry values", () => {
    expect(numericParameters({ map: 62, hr: "88", note: "stable", bad: "", nan: Number.NaN, inf: Infinity })).toEqual({ map: 62, hr: 88 });
  });
});
