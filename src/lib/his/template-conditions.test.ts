import { describe, expect, it } from "vitest";
import { evaluateFormula, sectionVisible, templateDefinitionSchema, type TemplateSection } from "./template-schema";

const section = (overrides: Partial<TemplateSection>): TemplateSection => ({
  id: "s1",
  title: "Section",
  fields: [],
  ...overrides,
}) as TemplateSection;

describe("conditional sections", () => {
  it("shows a section when every ALL rule matches", () => {
    const s = section({ conditions: { match: "ALL", rules: [
      { fieldId: "pregnant", operator: "IS_TRUE" },
      { fieldId: "weeks", operator: "CONTAINS", value: "2" },
    ] } });
    expect(sectionVisible(s, { pregnant: true, weeks: "24" })).toBe(true);
    expect(sectionVisible(s, { pregnant: true, weeks: "8" })).toBe(false);
  });

  it("shows a section when any ANY rule matches", () => {
    const s = section({ conditions: { match: "ANY", rules: [
      { fieldId: "age", operator: "EQUALS", value: "child" },
      { fieldId: "guardian", operator: "IS_FALSE" },
    ] } });
    expect(sectionVisible(s, { age: "adult", guardian: false })).toBe(true);
    expect(sectionVisible(s, { age: "adult", guardian: true })).toBe(false);
  });

  it("keeps honouring the legacy single condition", () => {
    const s = section({ condition: { fieldId: "gender", equals: "FEMALE" } });
    expect(sectionVisible(s, { gender: "FEMALE" })).toBe(true);
    expect(sectionVisible(s, { gender: "MALE" })).toBe(false);
  });

  it("shows sections with no condition", () => {
    expect(sectionVisible(section({}), {})).toBe(true);
  });
});

describe("evaluateFormula", () => {
  it("computes a BMI-style formula from field values", () => {
    expect(evaluateFormula("weight / (height * height)", { weight: 70, height: 1.75 })).toBeCloseTo(22.86, 1);
  });

  it("handles precedence, parentheses and decimals", () => {
    expect(evaluateFormula("(a + b) * 2 - 1", { a: 2, b: 3 })).toBe(9);
    expect(evaluateFormula("a * 0.5", { a: 5 })).toBe(2.5);
  });

  it("returns null for missing fields, division by zero and unsafe input", () => {
    expect(evaluateFormula("a + b", { a: 1 })).toBeNull();
    expect(evaluateFormula("a / b", { a: 1, b: 0 })).toBeNull();
    expect(evaluateFormula("alert(1)", {})).toBeNull();
  });

  it("ignores non-numeric field values instead of guessing", () => {
    expect(evaluateFormula("a + 1", { a: "five" })).toBeNull();
  });
});

describe("template definition schema", () => {
  it("accepts the new field types and presentation settings", () => {
    const parsed = templateDefinitionSchema.parse({
      output: { orientation: "LANDSCAPE", headerText: "Hospital header" },
      sections: [{
        id: "vitals", title: "Vitals",
        fields: [
          { id: "bp", label: "Blood pressure", type: "vitals" },
          { id: "bmi", label: "BMI", type: "calculated", formula: "weight / (height * height)" },
          { id: "score", label: "Score", type: "score" },
          { id: "initials", label: "Initials", type: "initials" },
        ],
      }],
      signatures: [],
    });
    expect(parsed.sections[0].fields).toHaveLength(4);
    expect(parsed.output.orientation).toBe("LANDSCAPE");
  });
});
