import { describe, expect, it } from "vitest";
import { diagnosticStatusLabel } from "./diagnostic-intake";

describe("diagnostic status labels", () => {
  it("uses patient-safe release language", () => {
    expect(diagnosticStatusLabel("SENT")).toBe("Released");
    expect(diagnosticStatusLabel("AWAITING_VERIFICATION")).toBe("Awaiting verification");
  });
});
