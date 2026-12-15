import { describe, expect, it } from "vitest";
import { DEFAULT_AI_POLICY, evaluateAiPolicy, parseAiPolicy } from "./governance";

const on = { enabled: true, features: {}, disabledFacilities: [], disabledModels: [] };

describe("AI governance policy", () => {
  it("is off by default and for a missing or malformed policy", () => {
    expect(DEFAULT_AI_POLICY.enabled).toBe(false);
    for (const raw of [undefined, null, "yes", 42, { enabled: "true" }, { features: "x" }]) {
      expect(evaluateAiPolicy(parseAiPolicy(raw), { feature: "PATIENT_ASSISTANT" })).toEqual({ allowed: false, reason: "NOT_ENABLED" });
    }
  });

  it("allows a call once enabled", () => {
    expect(evaluateAiPolicy(on, { feature: "PATIENT_ASSISTANT", facilityId: "f1", model: "m1" })).toEqual({ allowed: true });
  });

  it("switches off one feature without affecting others", () => {
    const policy = parseAiPolicy({ ...on, features: { PHARMACY_REVIEW: false } });
    expect(evaluateAiPolicy(policy, { feature: "PHARMACY_REVIEW" })).toEqual({ allowed: false, reason: "FEATURE_DISABLED" });
    expect(evaluateAiPolicy(policy, { feature: "ADMIN_SUMMARY" })).toEqual({ allowed: true });
  });

  it("switches off one organisation and one model version", () => {
    const policy = parseAiPolicy({ ...on, disabledFacilities: ["f1"], disabledModels: ["kimi-old"] });
    expect(evaluateAiPolicy(policy, { feature: "X", facilityId: "f1" })).toEqual({ allowed: false, reason: "FACILITY_DISABLED" });
    expect(evaluateAiPolicy(policy, { feature: "X", facilityId: "f2" })).toEqual({ allowed: true });
    expect(evaluateAiPolicy(policy, { feature: "X", model: "kimi-old" })).toEqual({ allowed: false, reason: "MODEL_DISABLED" });
    expect(evaluateAiPolicy(policy, { feature: "X", model: "kimi-new" })).toEqual({ allowed: true });
  });

  it("a master switch off beats any feature that is on", () => {
    const policy = parseAiPolicy({ enabled: false, features: { PATIENT_ASSISTANT: true } });
    expect(evaluateAiPolicy(policy, { feature: "PATIENT_ASSISTANT" }).allowed).toBe(false);
  });
});
