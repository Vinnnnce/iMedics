import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ user: vi.fn(), access: vi.fn(), create: vi.fn(), email: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.user }));
vi.mock("@/lib/facility-auth", () => ({ requireFacilityAccess: mocks.access }));
vi.mock("@/lib/facility-invitations", () => ({ createStaffInvitation: mocks.create, sendStaffInvitationEmail: mocks.email }));
vi.mock("@/lib/audit", () => ({ writeAudit: mocks.audit }));
vi.mock("@/lib/platform/access", () => ({ enforceRequestPolicy: vi.fn() }));
vi.mock("@/lib/security/mfa-policy", () => ({ enforceMfaPolicy: vi.fn() }));
vi.mock("@/lib/rls-context", () => ({ runWithRlsContext: (fn: () => Promise<Response>) => fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { POST } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "u1", role: "PATIENT", status: "ACTIVE", onboardingComplete: true, deletedAt: null, name: "Manager" });
  mocks.access.mockResolvedValue({ facility: { id: "f1", laboratoryName: "Facility" }, facilityRole: "OWNER", permissions: [] });
  mocks.create.mockResolvedValue({ staffId: "s1", inviteToken: "a".repeat(64), expiresAt: new Date("2099-01-01") });
});

it("returns the one-time code to the manager without sending an invitation email", async () => {
  const request = new NextRequest("https://care.example/api/facility/staff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "person@example.org", fullName: "Sample Person", facilityRole: "NURSE", manualActivation: true, expiryDays: 1 }) });
  const response = await POST(request, { params: Promise.resolve({}) });
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ activationCode: "a".repeat(64) });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ manualActivation: true, facilityId: "f1" }));
  expect(mocks.email).not.toHaveBeenCalled();
  expect(mocks.audit).toHaveBeenCalledOnce();
});
