import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  send: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.auth, requireRole: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { supportTicket: { findUnique: mocks.findUnique, update: mocks.update } } }));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn() }));
vi.mock("@/lib/superadmin/access", () => ({ requireAdminPermission: vi.fn(), getAdminAccess: vi.fn() }));
vi.mock("@/lib/security/mfa-policy", () => ({ enforceMfaPolicy: vi.fn() }));
vi.mock("@/lib/notifications/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notifications/email")>()),
  sendBestEffortEmail: mocks.send,
}));

import { PATCH } from "./route";

const id = "11111111-1111-4111-8111-111111111111";
const invoke = (body: object) => PATCH(new NextRequest("https://care.example/api/admin/support/tickets", {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ id, ...body }),
}), { params: Promise.resolve({}) });

describe("support ticket notifications", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue({ id, role: "ADMIN", status: "ACTIVE", onboardingComplete: true, deletedAt: null });
    mocks.findUnique.mockResolvedValue({
      id, status: "OPEN", reference: "SUP-ABCD2345", contactEmail: "user@example.test",
      firstResponseAt: null, resolvedAt: null, assignedToId: null, createdAt: new Date(),
    });
    mocks.update.mockResolvedValue({ updatedAt: new Date("2026-01-01T00:00:00Z") });
  });

  it("does not email reporters about internal notes or unchanged statuses", async () => {
    expect((await invoke({ note: "Internal note" })).status).toBe(200);
    expect((await invoke({ status: "OPEN" })).status).toBe(200);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("notifies the reporter of a status change using the contact page", async () => {
    expect((await invoke({ status: "RESOLVED" })).status).toBe(200);
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
      to: "user@example.test",
      text: expect.stringContaining("/contact"),
    }));
  });
});
