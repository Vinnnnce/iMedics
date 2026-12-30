import { afterEach, describe, expect, it, vi } from "vitest";
import { assertFacilityServicesEnabled, facilityServicesEnabled, isOpenAccountType, OPEN_ACCOUNT_TYPES } from "./availability";

describe("availability", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("opens registration to patients and doctors only", () => {
    expect(OPEN_ACCOUNT_TYPES).toEqual(["patient", "doctor"]);
    expect(isOpenAccountType("hospital")).toBe(false);
    expect(isOpenAccountType(undefined)).toBe(false);
  });

  it("keeps facility services closed unless explicitly enabled", () => {
    vi.stubEnv("NEXT_PUBLIC_FEATURE_FACILITY_SERVICES", "");
    expect(facilityServicesEnabled()).toBe(false);
    expect(() => assertFacilityServicesEnabled()).toThrow("coming soon");
  });
});
