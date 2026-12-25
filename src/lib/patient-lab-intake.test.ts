import { describe, expect, it } from "vitest";
import { computePatientLabFlag } from "./patient-lab-intake";

describe("patient laboratory result flagging", () => {
  it("uses only the source report range", () => {
    expect(computePatientLabFlag(12.5, 13, 17)).toBe("LOW");
    expect(computePatientLabFlag(15, 13, 17)).toBe("NORMAL");
    expect(computePatientLabFlag(18, 13, 17)).toBe("HIGH");
  });

  it("does not invent a flag when the range is absent", () => {
    expect(computePatientLabFlag(15, null, null)).toBeNull();
  });
});
