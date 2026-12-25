import { describe, expect, it } from "vitest";
import { buildClinicalWorkspaceHref } from "./clinical-workspace";

describe("buildClinicalWorkspaceHref", () => {
  it("builds a patient workspace route", () => {
    expect(buildClinicalWorkspaceHref("patient-123")).toBe("/doctor/workspace/patient-123");
  });

  it("links an appointment to the workspace", () => {
    expect(buildClinicalWorkspaceHref("patient 123", "appointment 456")).toBe(
      "/doctor/workspace/patient%20123?appointmentId=appointment%20456",
    );
  });
});
