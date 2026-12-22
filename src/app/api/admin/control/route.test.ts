import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { policyAllows } from "@/lib/platform/policy";

const mocks = vi.hoisted(() => ({
  user: { id: "00000000-0000-4000-8000-000000000001", role: "ADMIN", status: "ACTIVE", onboardingComplete: true, deletedAt: null },
  grant: vi.fn(),
  auth: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  audit: vi.fn(),
  users: vi.fn(),
  notifications: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireRole: vi.fn(async () => mocks.user), requireUser: vi.fn(async () => mocks.user) }));
vi.mock("@clerk/nextjs/server", () => ({ auth: mocks.auth }));
vi.mock("@/lib/security/mfa-policy", () => ({ enforceMfaPolicy: vi.fn() }));
vi.mock("@/lib/rls-context", () => ({ runWithRlsContext: (fn: () => Promise<Response>) => fn() }));
vi.mock("@/lib/organization/security", () => ({ controlAudit: mocks.audit }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  superAdminGrant: { findUnique: mocks.grant },
  $transaction: mocks.transaction,
} }));

import { POST } from "./route";

const request = (body: object) => new NextRequest("https://care.example/api/admin/control", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
const body = {
  action: "POLICY", key: "global-switch.PATIENTS", expectedRevision: 0,
  kind: "FEATURE", resource: "PATIENTS", mode: "DISABLED", rules: {},
  reason: "Planned maintenance for patient records", confirmation: "APPLY POLICY",
};
const params = { params: Promise.resolve({}) };

describe("global module switch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.grant.mockResolvedValue({ revokedAt: null, expiresAt: null });
    mocks.auth.mockResolvedValue({ sessionClaims: { fva: [0, 0] } });
    mocks.findFirst.mockResolvedValue(null);
    mocks.create.mockImplementation(async ({ data }) => ({ id: "policy-1", ...data }));
    mocks.users.mockResolvedValue([]);
    mocks.notifications.mockResolvedValue({ count: 0 });
    mocks.transaction.mockImplementation(async (fn) => fn({
      $queryRaw: vi.fn(),
      platformPolicy: { findFirst: mocks.findFirst, create: mocks.create },
      user: { findMany: mocks.users },
      notification: { createMany: mocks.notifications },
    }));
  });

  it("creates an audited policy that blocks writes without blocking reads", async () => {
    const response = await POST(request(body), params);
    expect(response.status).toBe(201);
    const { result } = await response.json();
    expect(result).toMatchObject({ resource: "PATIENTS", mode: "DISABLED", revision: 1 });
    expect(mocks.audit).toHaveBeenCalledOnce();
    const context = { accountType: "DOCTOR", role: "DOCTOR" };
    expect(policyAllows(result, context, "VIEW")).toBe(true);
    expect(policyAllows(result, context, "CREATE")).toBe(false);
  });

  it("requires a fresh MFA session and explicit confirmation", async () => {
    mocks.auth.mockResolvedValue({ sessionClaims: { fva: [0, -1] } });
    expect((await POST(request(body), params)).status).toBe(403);
    mocks.auth.mockResolvedValue({ sessionClaims: { fva: [0, 0] } });
    expect((await POST(request({ ...body, confirmation: "wrong" }), params)).status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("publishes an enabled revision to reverse the global switch", async () => {
    mocks.findFirst.mockResolvedValue({ revision: 1, resource: "PATIENTS", kind: "FEATURE", mode: "DISABLED", rules: {} });
    const response = await POST(request({ ...body, mode: "ENABLED", expectedRevision: 1 }), params);
    expect(response.status).toBe(201);
    expect((await response.json()).result).toMatchObject({ revision: 2, mode: "ENABLED" });
    expect(mocks.audit).toHaveBeenCalledOnce();
  });

  it("rejects stale changes and scoped policies in the global switch namespace", async () => {
    mocks.findFirst.mockResolvedValue({ revision: 1, resource: "PATIENTS", kind: "FEATURE" });
    expect((await POST(request(body), params)).status).toBe(409);
    expect((await POST(request({ ...body, rules: { accountTypes: ["PATIENT"] } }), params)).status).toBe(403);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
