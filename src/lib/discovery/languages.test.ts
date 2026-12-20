import { describe, expect, it } from "vitest";
import { describeDoctorLanguages, matchConsultationLanguage, normalizeLanguageCode } from "./languages";

const doctor = [
  { code: "en", name: "English", proficiency: "FLUENT" as const },
  { code: "fr", name: "French", proficiency: "BASIC" as const },
];

describe("consultation language matching", () => {
  it("matches the patient's highest-priority listed language", () => {
    const match = matchConsultationLanguage(
      [
        { code: "fr", rank: 0, name: "French" },
        { code: "en", rank: 1, name: "English" },
      ],
      doctor,
    );
    expect(match.code).toBe("en");
    expect(match.clinicallyAdequate).toBe(true);
    expect(match.reason).toBe("Consults in English");
  });
  it("does not treat basic proficiency as adequate for a consultation", () => {
    const match = matchConsultationLanguage([{ code: "fr", rank: 0, name: "French" }], doctor);
    expect(match.code).toBe("fr");
    expect(match.clinicallyAdequate).toBe(false);
    expect(match.reason).toContain("interpreter");
  });
  it("returns no match when nothing is shared", () => {
    expect(matchConsultationLanguage([{ code: "de", rank: 0 }], doctor)).toMatchObject({
      code: null,
      clinicallyAdequate: false,
      reason: null,
    });
  });
  it("normalises and trims language codes", () => {
    expect(normalizeLanguageCode("  EN-us ")).toBe("en-us");
  });
  it("summarises languages with proficiency and verification", () => {
    expect(describeDoctorLanguages([{ code: "en", name: "English", proficiency: "NATIVE", verified: true }])).toEqual([
      "English — Native (verified)",
    ]);
  });
});
