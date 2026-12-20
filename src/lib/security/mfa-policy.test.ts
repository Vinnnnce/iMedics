import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({ auth }));

import type { User } from "@prisma/client";
import { enforceMfaPolicy, hasFreshSecondFactor } from "./mfa-policy";

describe("MFA policy", () => {
  beforeEach(() => auth.mockReset());

  it.each(["PATIENT", "DOCTOR", "LAB_SCIENTIST"] as const)(
    "does not require a second factor for %s accounts",
    async (role) => {
      await expect(enforceMfaPolicy({ id: "u1", role } as User)).resolves.toBeUndefined();
      expect(auth).not.toHaveBeenCalled();
    },
  );

  it("requires a fresh first and second factor for administrators", async () => {
    const admin = { id: "u1", role: "ADMIN" } as User;
    for (const fva of [undefined, [1, -1], [16, 1], [1, 11]]) {
      auth.mockResolvedValue({ sessionClaims: { fva } });
      await expect(enforceMfaPolicy(admin)).rejects.toMatchObject({ status: 403 });
    }
    auth.mockResolvedValue({ sessionClaims: { fva: [15, 10] } });
    await expect(enforceMfaPolicy(admin)).resolves.toBeUndefined();
  });

  it("rejects malformed or missing verification ages", () => {
    expect(hasFreshSecondFactor(undefined)).toBe(false);
    expect(hasFreshSecondFactor([1])).toBe(false);
    expect(hasFreshSecondFactor([1, "1"])).toBe(false);
  });
});
