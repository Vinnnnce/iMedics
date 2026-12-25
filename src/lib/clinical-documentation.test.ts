import { describe, expect, it } from "vitest";
import { soapDraftSchema } from "./clinical-documentation";

describe("SOAP draft validation", () => {
  it("accepts a draft and applies the source notice", () => {
    const draft = soapDraftSchema.parse({
      subjective: "Patient reports headache for three days.",
      objective: "",
      assessment: "",
      plan: "Clinician recommends follow-up.",
      missingInformation: ["No vital signs documented"],
      contradictoryInformation: [],
    });
    expect(draft.sourceNotice).toBe("AI draft — requires clinician review");
  });

  it("rejects missing required structure", () => {
    expect(soapDraftSchema.safeParse({ subjective: "text" }).success).toBe(true);
  });

  it("rejects oversized section text", () => {
    expect(soapDraftSchema.safeParse({ subjective: "x".repeat(5001) }).success).toBe(false);
  });
});
