import { describe, expect, it } from "vitest";
import { canAccessStudy, hashShareToken, instanceKey, isStagingKeyFor, matchPatient, shareProblem } from "./service";

const chart = { firstName: "Jane", lastName: "Doe", dateOfBirth: new Date("1990-04-02"), gender: "FEMALE" };
describe("matchPatient", () => {
  it("verifies matching demographics, tolerating case and initials", () => {
    expect(matchPatient({ patientName: "DOE^JANE", patientBirthDate: "19900402", patientSex: "F" }, chart).result).toBe("VERIFIED");
    expect(matchPatient({ patientName: "doe^j", patientBirthDate: null, patientSex: null }, chart).result).toBe("VERIFIED");
  });
  it("sends mismatches and unnamed images to human review with reasons", () => {
    expect(matchPatient({ patientName: "ROE^JANE", patientBirthDate: "19900402", patientSex: "F" }, chart).reasons[0]).toContain("name");
    expect(matchPatient({ patientName: "DOE^JANE", patientBirthDate: "19800101", patientSex: "F" }, chart).reasons[0]).toContain("birth");
    expect(matchPatient({ patientName: "DOE^JANE", patientBirthDate: "19900402", patientSex: "M" }, chart).reasons[0]).toContain("Sex");
    expect(matchPatient({ patientName: null, patientBirthDate: null, patientSex: null }, chart).result).toBe("NEEDS_REVIEW");
  });
});
describe("access and sharing", () => {
  it("lets only the performing or ordering facility open a study", () => {
    const study = { performingFacilityId: "a", orderingFacilityId: "b" };
    expect(canAccessStudy(study, "a")).toBe(true); expect(canAccessStudy(study, "b")).toBe(true); expect(canAccessStudy(study, "c")).toBe(false);
    expect(canAccessStudy({ performingFacilityId: "a", orderingFacilityId: null }, "b")).toBe(false);
  });
  it("rejects revoked, expired and exhausted shares", () => {
    const now = new Date("2026-11-30"); const base = { revokedAt: null, expiresAt: new Date("2026-12-05"), maxViews: 2, viewCount: 1 };
    expect(shareProblem(base, now)).toBeNull();
    expect(shareProblem({ ...base, revokedAt: new Date() }, now)).toBe("REVOKED");
    expect(shareProblem({ ...base, expiresAt: new Date("2026-11-29") }, now)).toBe("EXPIRED");
    expect(shareProblem({ ...base, viewCount: 2 }, now)).toBe("VIEW_LIMIT");
  });
  it("derives storage keys server-side and only accepts the caller's own staging keys", () => {
    expect(instanceKey("f", "1.2.3", "1.2.3.4")).toMatch(/^imaging\/f\/[0-9a-f]{24}\/[0-9a-f]{32}$/);
    expect(instanceKey("f", "../../x", "y")).not.toContain("..");
    const id = "11111111-1111-4111-8111-111111111111";
    expect(isStagingKeyFor(`imaging-staging/f1/${id}`, "f1")).toBe(true);
    expect(isStagingKeyFor(`imaging-staging/f2/${id}`, "f1")).toBe(false);
    expect(isStagingKeyFor(`imaging-staging/f1/../${id}`, "f1")).toBe(false);
    expect(hashShareToken("t")).toHaveLength(64);
  });
});
