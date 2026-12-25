import { describe, expect, it } from "vitest";
import { canTransitionConsultationSession } from "./consultation-session";

describe("consultation session lifecycle", () => {
  it("allows start and pause/resume transitions", () => {
    expect(canTransitionConsultationSession("NOT_STARTED", "ACTIVE")).toBe(true);
    expect(canTransitionConsultationSession("ACTIVE", "PAUSED")).toBe(true);
    expect(canTransitionConsultationSession("PAUSED", "ACTIVE")).toBe(true);
  });

  it("allows safe completion from active or paused", () => {
    expect(canTransitionConsultationSession("ACTIVE", "COMPLETED")).toBe(true);
    expect(canTransitionConsultationSession("PAUSED", "COMPLETED")).toBe(true);
  });

  it("rejects transitions after completion or cancellation", () => {
    expect(canTransitionConsultationSession("COMPLETED", "ACTIVE")).toBe(false);
    expect(canTransitionConsultationSession("CANCELLED", "PAUSED")).toBe(false);
  });
});
