import { describe, expect, it } from "vitest";
import { InvestigationItemStatus } from "@prisma/client";
import { LIFECYCLE_STAGES, PATIENT_STAGE_LABEL, lifecycleIndex, lifecycleStage, orderLifecycle } from "./lifecycle";
import { workflowSteps } from "./workflow";

describe("blueprint FR-007 order lifecycle", () => {
  it("maps every workflow status (no status can be left unmapped)", () => {
    for (const status of Object.values(InvestigationItemStatus)) {
      expect(lifecycleStage(status), status).toBeDefined();
    }
  });

  it("never moves backwards along either domain's happy path", () => {
    for (const domain of ["LABORATORY", "DIAGNOSTIC"] as const) {
      let last = -1;
      for (const step of workflowSteps(domain)) {
        const idx = lifecycleIndex(lifecycleStage(step));
        expect(idx, `${domain}:${step}`).toBeGreaterThanOrEqual(last);
        last = idx;
      }
      expect(lifecycleStage(workflowSteps(domain).at(-1)!)).toBe("CLOSED");
    }
  });

  it("only reports a result as released once it is released", () => {
    expect(lifecycleStage("SIGNED")).toBe("VALIDATED");
    expect(lifecycleStage("VERIFIED")).toBe("VALIDATED");
    expect(lifecycleStage("RELEASED")).toBe("RELEASED");
  });

  it("order stage is the least advanced active item", () => {
    expect(orderLifecycle(["RELEASED", "PROCESSING"])).toBe("IN_PROGRESS");
    expect(orderLifecycle(["RELEASED", "CANCELLED"])).toBe("RELEASED");
    expect(orderLifecycle(["CANCELLED", "CANCELLED"])).toBe("CANCELLED");
    expect(orderLifecycle([])).toBe("REQUESTED");
  });

  it("a rejected specimen is surfaced as an action, not progress", () => {
    expect(orderLifecycle(["RELEASED", "SAMPLE_REJECTED"])).toBe("ACTION_NEEDED");
  });

  it("has patient wording for every outcome", () => {
    for (const stage of [...LIFECYCLE_STAGES, "CANCELLED", "ACTION_NEEDED"] as const) {
      expect(PATIENT_STAGE_LABEL[stage]).toBeTruthy();
    }
  });
});
