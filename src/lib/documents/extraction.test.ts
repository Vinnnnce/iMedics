import { describe, expect, it } from "vitest";
import { extractedReportSchema } from "./extraction";
import { toLabValueRow } from "./lab-values";

describe("extractedReportSchema", () => {
  it("treats a row with no certainty flag as uncertain and drops null fields", () => {
    const report = extractedReportSchema.parse({ documentType: "nonsense", patientName: null, values: [{ name: "Hb", value: "11.2", unit: null }] });
    expect(report.documentType).toBe("OTHER");
    expect(report.values[0]).toMatchObject({ uncertain: true, unit: undefined });
  });

  it("rejects a value without a result", () => {
    expect(extractedReportSchema.safeParse({ documentType: "LAB_RESULT", values: [{ name: "Hb", value: "" }] }).success).toBe(false);
  });
});

describe("toLabValueRow", () => {
  it("keeps the printed text and derives numbers only where they exist", () => {
    expect(toLabValueRow({ name: "HIV screen", value: "Non-reactive" })).toMatchObject({ code: "HIV_SCREEN", value: "Non-reactive", numericValue: null });
    expect(toLabValueRow({ name: "Hb", value: "11.2", refLow: "12", refHigh: "16" })).toMatchObject({ numericValue: 11.2, refLow: 12, refHigh: 16 });
  });
});
