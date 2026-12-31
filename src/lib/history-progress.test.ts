import { expect, it } from "vitest";
import { isSectionRecorded } from "./history-progress";

it("treats blanks, unticked boxes and empty lists as not recorded", () => {
  const values = { chiefComplaint: "", hasDiabetes: false, hasStroke: true, allergies: [], pregnancies: 0 };
  expect(isSectionRecorded(values, "complaint")).toBe(false);
  expect(isSectionRecorded(values, "allergies")).toBe(false);
  expect(isSectionRecorded(values, "chronic")).toBe(true);
  expect(isSectionRecorded(values, "reproductive")).toBe(true);
});
