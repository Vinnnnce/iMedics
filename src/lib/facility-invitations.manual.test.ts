import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(),
  staffFind: vi.fn(),
  staffUpdate: vi.fn(),
  staffReturn: vi.fn(),
  userUpdate: vi.fn(),
  audit: vi.fn(),
  receipt: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({ currentUser: mocks.identity }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (fn: (tx: object) => unknown) => fn({
      facilityStaff: { findUnique: mocks.staffFind, updateMany: mocks.staffUpdate, findUniqueOrThrow: mocks.staffReturn },
      user: { updateMany: mocks.userUpdate },
    }),
  },
}));
vi.mock("@/lib/organization/security", () => ({ controlAudit: mocks.audit, validateOrganizationLinks: vi.fn() }));
vi.mock("@/lib/legal/record", () => ({ recordPolicyReceipt: mocks.receipt }));

import { activatePreRegisteredStaff, createStaffInvitation, hashInviteToken } from "./facility-invitations";

const user = { id: "u1", role: "PATIENT", status: "ACTIVE", email: "person@example.org", deletedAt: null, onboardingComplete: false } as User;
const staff = { id: "s1", facilityId: "f1", email: "person@example.org", status: "INVITED", invitationState: "PENDING_MANUAL_ACTIVATION", inviteToken: "stored", inviteExpiresAt: new Date("2099-01-01"), userId: null, acceptedAt: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.identity.mockResolvedValue({ passwordEnabled: true, emailAddresses: [{ emailAddress: user.email, verification: { status: "verified" } }] });
  mocks.staffFind.mockResolvedValue(staff);
  mocks.staffUpdate.mockResolvedValue({ count: 1 });
  mocks.userUpdate.mockResolvedValue({ count: 1 });
  mocks.staffReturn.mockResolvedValue({ ...staff, userId: user.id, status: "ACTIVE" });
});

describe("manual staff activation", () => {
  it("creates a pending manual registration without storing the activation code", async () => {
    const tx = {
      facilityStaff: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({ id: "s1" }),
      },
    };
    const result = await createStaffInvitation({
      facilityId: "f1", email: "person@example.org", fullName: "Sample Person",
      facilityRole: "NURSE", invitedById: "manager", manualActivation: true, expiryDays: 1,
    }, tx as never);
    expect(result.inviteToken).toHaveLength(64);
    expect(tx.facilityStaff.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: "INVITED", invitationState: "PENDING_MANUAL_ACTIVATION", inviteToken: hashInviteToken(result.inviteToken) }),
    }));
  });

  it("activates only after a verified email and password, recording onboarding and audit", async () => {
    await activatePreRegisteredStaff(user, "a".repeat(64));
    expect(mocks.staffUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: "INVITED", invitationState: "PENDING_MANUAL_ACTIVATION", userId: null }),
      data: expect.objectContaining({ userId: user.id, status: "ACTIVE", inviteToken: null }),
    }));
    expect(mocks.userUpdate).toHaveBeenCalledOnce();
    expect(mocks.receipt).toHaveBeenCalledWith(expect.anything(), user.id, "STAFF");
    expect(mocks.audit).toHaveBeenCalledOnce();
  });

  it("rejects unverified email, missing passwords, and the wrong account", async () => {
    mocks.identity.mockResolvedValueOnce({ passwordEnabled: true, emailAddresses: [] });
    await expect(activatePreRegisteredStaff(user, "a".repeat(64))).rejects.toThrow("Verify");
    mocks.identity.mockResolvedValueOnce({ passwordEnabled: false, emailAddresses: [{ emailAddress: user.email, verification: { status: "verified" } }] });
    await expect(activatePreRegisteredStaff(user, "a".repeat(64))).rejects.toThrow("password");
    mocks.staffFind.mockResolvedValueOnce({ ...staff, email: "other@example.org" });
    await expect(activatePreRegisteredStaff(user, "a".repeat(64))).rejects.toThrow("email address");
    expect(mocks.staffUpdate).not.toHaveBeenCalled();
  });

  it("rejects expired or already-consumed codes", async () => {
    mocks.staffFind.mockResolvedValueOnce({ ...staff, inviteExpiresAt: new Date("2000-01-01") });
    await expect(activatePreRegisteredStaff(user, "a".repeat(64))).rejects.toThrow("expired");
    mocks.staffUpdate.mockResolvedValueOnce({ count: 0 });
    await expect(activatePreRegisteredStaff(user, "a".repeat(64))).rejects.toThrow("already been used");
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("preserves an existing account's credentials and onboarding", async () => {
    await activatePreRegisteredStaff({ ...user, onboardingComplete: true }, "a".repeat(64));
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.receipt).not.toHaveBeenCalled();
  });

  it("does not bypass password setup if an account finishes other onboarding first", async () => {
    mocks.identity.mockResolvedValueOnce({ passwordEnabled: false, emailAddresses: [{ emailAddress: user.email, verification: { status: "verified" } }] });
    await expect(activatePreRegisteredStaff({ ...user, onboardingComplete: true }, "a".repeat(64))).rejects.toThrow("password");
    expect(mocks.staffUpdate).not.toHaveBeenCalled();
  });
});
