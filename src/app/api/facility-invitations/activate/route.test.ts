import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ activate: vi.fn(), user: vi.fn(), ipLimit: vi.fn(), userLimit: vi.fn(), mfa: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.user }));
vi.mock("@/lib/platform/access", () => ({ enforceRequestPolicy: vi.fn() }));
vi.mock("@/lib/security/mfa-policy", () => ({ enforceMfaPolicy: mocks.mfa }));
vi.mock("@/lib/rls-context", () => ({ runWithRlsContext: (fn: () => Promise<Response>) => fn() }));
vi.mock("@/lib/rate-limit", () => ({ enforceAnonymousRateLimit: mocks.ipLimit, enforceRateLimit: mocks.userLimit }));
vi.mock("@/lib/facility-invitations", () => ({ activatePreRegisteredStaff: mocks.activate }));

import { POST } from "./route";
import { POLICY_RELEASE } from "@/lib/legal/release";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "u1", role: "PATIENT", status: "ACTIVE", deletedAt: null, onboardingComplete: false });
  mocks.activate.mockResolvedValue({ facilityId: "11111111-1111-4111-8111-111111111111" });
});

it("requires consent, applies fail-closed limits and selects the activated facility", async () => {
  const body = { code: "a".repeat(64), termsAccepted: true, privacyAccepted: true, policyVersion: POLICY_RELEASE.version };
  const request = new NextRequest("https://care.example/api/facility-invitations/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const response = await POST(request, { params: Promise.resolve({}) });
  expect(response.status).toBe(200);
  expect(mocks.activate).toHaveBeenCalledOnce();
  expect(mocks.ipLimit).toHaveBeenCalledWith(expect.anything(), request, { failOpen: false });
  expect(mocks.userLimit).toHaveBeenCalledWith(expect.anything(), "user-u1", { failOpen: false });
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
});

it.each([
  [" Ab3Cd4Ef ", "ab3cd4ef"],
  ["A".repeat(64), "a".repeat(64)],
])("accepts and normalizes activation code %s", async (code, normalized) => {
  const request = new NextRequest("https://care.example/api/facility-invitations/activate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, termsAccepted: true, privacyAccepted: true, policyVersion: POLICY_RELEASE.version }),
  });
  const response = await POST(request, { params: Promise.resolve({}) });
  expect(response.status).toBe(200);
  expect(mocks.activate).toHaveBeenCalledWith(expect.anything(), normalized);
});

it.each(["a".repeat(7), "a".repeat(9), "abcd-234", "z".repeat(64)])("rejects malformed activation code %s", async (code) => {
  const request = new NextRequest("https://care.example/api/facility-invitations/activate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, termsAccepted: true, privacyAccepted: true, policyVersion: POLICY_RELEASE.version }),
  });
  const response = await POST(request, { params: Promise.resolve({}) });
  expect(response.status).toBe(400);
  expect(mocks.activate).not.toHaveBeenCalled();
});

it("rejects missing policy acknowledgement before consuming the code", async () => {
  const request = new NextRequest("https://care.example/api/facility-invitations/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "a".repeat(64), termsAccepted: false, privacyAccepted: true, policyVersion: POLICY_RELEASE.version }) });
  const response = await POST(request, { params: Promise.resolve({}) });
  expect(response.status).toBe(400);
  expect(mocks.activate).not.toHaveBeenCalled();
});
