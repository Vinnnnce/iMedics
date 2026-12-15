import { describe, expect, it } from "vitest";
import { documentTrust } from "./shared";

describe("document trust label (blueprint §5)", () => {
  it("a patient's own upload is unverified until a clinician reviews it", () => {
    expect(documentTrust({ source: "PATIENT_SUPPLIED", verifiedAt: null })).toEqual({ verified: false, label: "Patient-supplied · not yet verified" });
  });
  it("a clinician's review makes it verified but still says where it came from", () => {
    const t = documentTrust({ source: "PATIENT_SUPPLIED", verifiedAt: new Date() });
    expect(t.verified).toBe(true);
    expect(t.label).toContain("Patient-supplied");
  });
  it("files added by clinicians or facilities are verified", () => {
    for (const source of ["CLINICIAN_ADDED", "FACILITY_ISSUED"] as const) expect(documentTrust({ source, verifiedAt: new Date() })).toEqual({ verified: true, label: "Verified" });
  });
});
