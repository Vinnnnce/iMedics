import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { forbidden } from "@/lib/errors";

const mocks = vi.hoisted(() => ({
  user: { id: "11111111-1111-4111-8111-111111111111", role: "PATIENT", status: "ACTIVE", onboardingComplete: true, deletedAt: null },
  policy: vi.fn(),
  patient: vi.fn(),
  appointment: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireRole: vi.fn(async () => mocks.user), requireUser: vi.fn(async () => mocks.user) }));
vi.mock("@/lib/platform/access", () => ({ enforceRequestPolicy: vi.fn(), assertPlatformPolicy: mocks.policy }));
vi.mock("@/lib/security/mfa-policy", () => ({ enforceMfaPolicy: vi.fn() }));
vi.mock("@/lib/rls-context", () => ({ runWithRlsContext: (fn: () => Promise<Response>) => fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { patient: { findFirst: mocks.patient }, appointment: { findFirst: mocks.appointment } } }));
vi.mock("@/lib/access", () => ({ getVerifiedDoctorProfile: vi.fn(async () => ({ id: "doctor-id" })) }));

import { POST } from "./route";
import { PATCH } from "./[id]/route";
import { POST as reschedule } from "./[id]/reschedule/route";

const invoke = (mode: string) => POST(new NextRequest("https://care.example/api/appointments", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ doctorId: "22222222-2222-4222-8222-222222222222", scheduledAt: "2030-01-01T10:00:00Z", mode }),
}), { params: Promise.resolve({}) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.policy.mockResolvedValue(undefined);
  mocks.patient.mockResolvedValue(null);
  mocks.user.role = "PATIENT";
});

it.each(["VIDEO", "CHAT"])("blocks a %s booking when telemedicine is switched off", async (mode) => {
  mocks.policy.mockRejectedValue(forbidden("Telemedicine is read-only"));
  expect((await invoke(mode)).status).toBe(403);
  expect(mocks.policy).toHaveBeenCalledWith(mocks.user, "FEATURE", "TELEMEDICINE", "CREATE");
  expect(mocks.patient).not.toHaveBeenCalled();
});

it("does not apply the telemedicine switch to an in-person booking", async () => {
  expect((await invoke("IN_PERSON")).status).toBe(409);
  expect(mocks.policy).not.toHaveBeenCalled();
});

it("blocks rescheduling a remote appointment when telemedicine is switched off", async () => {
  mocks.policy.mockRejectedValue(forbidden("Telemedicine is read-only"));
  mocks.appointment.mockResolvedValue({ mode: "VIDEO" });
  const response = await reschedule(new NextRequest("https://care.example/api/appointments/22222222-2222-4222-8222-222222222222/reschedule", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scheduledAt: "2030-01-01T10:00:00Z" }),
  }), { params: Promise.resolve({ id: "22222222-2222-4222-8222-222222222222" }) });
  expect(response.status).toBe(403);
  expect(mocks.policy).toHaveBeenCalledWith(mocks.user, "FEATURE", "TELEMEDICINE", "EDIT");
});

it("blocks starting a remote appointment but does not apply the switch to cancellation", async () => {
  mocks.user.role = "DOCTOR";
  mocks.policy.mockRejectedValue(forbidden("Telemedicine is read-only"));
  mocks.appointment.mockResolvedValue({ mode: "CHAT", status: "COMPLETED" });
  const invokeStatus = (status: string) => PATCH(new NextRequest("https://care.example/api/appointments/22222222-2222-4222-8222-222222222222", {
    method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }),
  }), { params: Promise.resolve({ id: "22222222-2222-4222-8222-222222222222" }) });
  expect((await invokeStatus("IN_PROGRESS")).status).toBe(403);
  mocks.policy.mockClear();
  expect((await invokeStatus("CANCELLED")).status).toBe(409);
  expect(mocks.policy).not.toHaveBeenCalled();
});
