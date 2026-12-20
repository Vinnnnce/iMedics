import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  user: { id: "u1", role: "ADMIN", status: "ACTIVE", onboardingComplete: true, deletedAt: null },
  requireRole: vi.fn(),
  requireAdminPermission: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireRole, requireRole: mocks.requireRole }));
vi.mock("@/lib/security/mfa-policy", () => ({
  MFA_POLICY_KEY: "security.mfaPolicy",
  enforceMfaPolicy: vi.fn(),
}));
vi.mock("@/lib/platform/access", () => ({ enforceRequestPolicy: vi.fn() }));
vi.mock("@/lib/rls-context", () => ({ runWithRlsContext: (fn: () => Promise<Response>) => fn() }));
vi.mock("@/lib/superadmin/access", () => ({ requireAdminPermission: mocks.requireAdminPermission }));
vi.mock("@/lib/organization/security", () => ({ controlAudit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));

import { POST } from "./route";

describe("legacy MFA policy setting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireRole.mockResolvedValue(mocks.user);
    mocks.requireAdminPermission.mockResolvedValue({ superAdmin: true });
  });

  it("rejects attempts to configure obsolete non-admin MFA requirements", async () => {
    const response = await POST(new NextRequest("https://care.example/api/admin/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: "security.mfaPolicy", value: { requiredRoles: ["DOCTOR"], requiredFacilityRoles: ["OWNER"] } }),
    }), { params: Promise.resolve({}) });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("no longer configurable") });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
