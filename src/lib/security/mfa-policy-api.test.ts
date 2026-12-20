import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  user: { id: "u1", role: "DOCTOR", status: "ACTIVE", onboardingComplete: true, deletedAt: null },
  auth: vi.fn(),
  requireUser: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({ auth: mocks.auth }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser, requireRole: mocks.requireUser }));
vi.mock("@/lib/platform/access", () => ({ enforceRequestPolicy: vi.fn() }));
vi.mock("@/lib/rls-context", () => ({ runWithRlsContext: (fn: () => Promise<Response>) => fn() }));

import { withAuth } from "@/lib/api";

const handler = vi.fn(async () => Response.json({ ok: true }));
const route = withAuth(null, handler);

describe("MFA on authenticated API requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue(mocks.user);
    mocks.auth.mockResolvedValue({ sessionClaims: { fva: [1, -1] } });
  });

  it.each([
    ["PATIENT", "/api/patient/data-requests", { action: "close" }],
    ["DOCTOR", "/api/facility/his/documents/document-a/actions", { action: "sign" }],
    ["LAB_SCIENTIST", "/api/facility/break-glass", { action: "approve" }],
  ])("allows %s sensitive actions without MFA", async (role, path, body) => {
    mocks.user.role = role;
    const response = await route(new NextRequest(`https://care.example${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }), { params: Promise.resolve({}) });
    expect(response.status).toBe(200);
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledOnce();
  });

  it("still blocks an admin without fresh MFA before a sensitive action", async () => {
    mocks.user.role = "ADMIN";
    const response = await route(new NextRequest("https://care.example/api/admin/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }), { params: Promise.resolve({}) });
    expect(response.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });
});
