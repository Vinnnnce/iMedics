import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn(), auth: vi.fn(), redirect: vi.fn((path: string): never => { throw new Error(`redirect:${path}`); }) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@clerk/nextjs/server", () => ({ auth: mocks.auth }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { requireAdminMfaSetupPage, requirePageRole } from "./guards";

describe("administrator page MFA", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ role: "ADMIN", status: "ACTIVE", onboardingComplete: true });
  });

  it("redirects administrators with no recent MFA to verification", async () => {
    mocks.auth.mockResolvedValue({ sessionClaims: { fva: [1, -1] } });
    await expect(requirePageRole("ADMIN")).rejects.toThrow("redirect:/verify-admin-mfa");
  });

  it("allows administrators with fresh MFA", async () => {
    mocks.auth.mockResolvedValue({ sessionClaims: { fva: [15, 10] } });
    await expect(requirePageRole("ADMIN")).resolves.toMatchObject({ role: "ADMIN" });
  });

  it("allows the verification page without MFA but still checks the administrator role", async () => {
    await expect(requireAdminMfaSetupPage()).resolves.toMatchObject({ role: "ADMIN" });
    expect(mocks.auth).not.toHaveBeenCalled();
    mocks.getCurrentUser.mockResolvedValue({ role: "PATIENT", status: "ACTIVE", onboardingComplete: true });
    await expect(requireAdminMfaSetupPage()).rejects.toThrow("redirect:/");
  });

  it("does not enforce MFA for non-administrator pages", async () => {
    mocks.getCurrentUser.mockResolvedValue({ role: "DOCTOR", status: "ACTIVE", onboardingComplete: true });
    await expect(requirePageRole("DOCTOR")).resolves.toMatchObject({ role: "DOCTOR" });
    expect(mocks.auth).not.toHaveBeenCalled();
  });
});
