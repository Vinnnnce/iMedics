import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, findMany, auth } = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn(), auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { platformSetting: { findUnique }, facilityStaff: { findMany } } }));
vi.mock("@clerk/nextjs/server", () => ({ auth }));

import type { User } from "@prisma/client";
import {
  DEFAULT_MFA_POLICY,
  enforceMfaPolicy,
  hasFreshSecondFactor,
  hasVerifiedSecondFactor,
  mfaRequired,
  parseMfaPolicy,
  resetMfaPolicyCache,
  requiresSensitiveMfa,
} from "./mfa-policy";

const user = { id: "u1", role: "DOCTOR" } as User;

describe("MFA policy", () => {
  beforeEach(() => {
    resetMfaPolicyCache();
    findUnique.mockReset(); findMany.mockReset(); auth.mockReset();
  });

  it("ships empty and tolerates malformed settings", () => {
    expect(DEFAULT_MFA_POLICY).toEqual({ requiredRoles: [], requiredFacilityRoles: [] });
    expect(parseMfaPolicy({ requiredRoles: "ADMIN" })).toEqual(DEFAULT_MFA_POLICY);
    expect(parseMfaPolicy(null)).toEqual(DEFAULT_MFA_POLICY);
  });

  it("recognises a verified second factor from Clerk's fva claim", () => {
    expect(hasVerifiedSecondFactor([3, 2])).toBe(true);
    expect(hasVerifiedSecondFactor([3, -1])).toBe(false);
    expect(hasVerifiedSecondFactor([3])).toBe(false);
    expect(hasVerifiedSecondFactor(undefined)).toBe(false);
  });

  it("recognises a fresh second factor within the privileged-action window", () => {
    expect(hasFreshSecondFactor([5, 3])).toBe(true);
    expect(hasFreshSecondFactor([16, 3])).toBe(false);
    expect(hasFreshSecondFactor([5, 11])).toBe(false);
  });

  it("classifies privileged and sensitive mutations", async () => {
    await expect(requiresSensitiveMfa(new Request("https://care.example/api/admin/settings", { method: "GET" }))).resolves.toBe(false);
    await expect(requiresSensitiveMfa(new Request("https://care.example/api/admin/settings", { method: "POST" }))).resolves.toBe(true);
    await expect(requiresSensitiveMfa(new Request("https://care.example/api/facility/break-glass", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ patientId: "patient-a", justification: "Emergency clinical access" }),
    }))).resolves.toBe(true);
  });

  it("requires MFA by account role or by facility role", () => {
    const policy = parseMfaPolicy({ requiredRoles: ["ADMIN"], requiredFacilityRoles: ["OWNER"] });
    expect(mfaRequired(policy, { role: "ADMIN", facilityRoles: [] })).toBe(true);
    expect(mfaRequired(policy, { role: "DOCTOR", facilityRoles: ["OWNER"] })).toBe(true);
    expect(mfaRequired(policy, { role: "DOCTOR", facilityRoles: ["NURSE"] })).toBe(false);
  });

  it("changes nothing while no role is required (no session lookup at all)", async () => {
    findUnique.mockResolvedValue(null);
    await expect(enforceMfaPolicy(user)).resolves.toBeUndefined();
    expect(auth).not.toHaveBeenCalled();
  });

  it("refuses a required role whose session has no second factor, and allows one that has", async () => {
    findUnique.mockResolvedValue({ value: { requiredRoles: ["DOCTOR"] } });
    auth.mockResolvedValue({ sessionClaims: { fva: [2, -1] } });
    await expect(enforceMfaPolicy(user)).rejects.toMatchObject({ status: 403 });
    resetMfaPolicyCache();
    auth.mockResolvedValue({ sessionClaims: { fva: [2, 1] } });
    await expect(enforceMfaPolicy(user)).resolves.toBeUndefined();
  });

  it("applies to facility owners found through their active membership", async () => {
    findUnique.mockResolvedValue({ value: { requiredFacilityRoles: ["OWNER"] } });
    findMany.mockResolvedValue([{ facilityRole: "OWNER" }]);
    auth.mockResolvedValue({ sessionClaims: { fva: [2, -1] } });
    await expect(enforceMfaPolicy(user)).rejects.toMatchObject({ status: 403 });
  });

  it("requires a fresh second factor for sensitive mutations even when no role policy is configured", async () => {
    findUnique.mockResolvedValue(null);
    findMany.mockResolvedValue([]);
    auth.mockResolvedValue({ sessionClaims: { fva: [2, 20] } });
    const req = new Request("https://care.example/api/facility/his/documents/document-a/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "sign" }),
    });
    await expect(enforceMfaPolicy(user, req)).rejects.toMatchObject({ status: 403 });
  });

  it("enforces fresh MFA for administrators even on reads with no configured role policy", async () => {
    findUnique.mockResolvedValue(null);
    const admin = { ...user, role: "ADMIN" } as User;
    auth.mockResolvedValue({ sessionClaims: { fva: [1, -1] } });
    await expect(enforceMfaPolicy(admin)).rejects.toMatchObject({ status: 403 });
    auth.mockResolvedValue({ sessionClaims: { fva: [16, 1] } });
    await expect(enforceMfaPolicy(admin)).rejects.toMatchObject({ status: 403 });
    auth.mockResolvedValue({ sessionClaims: { fva: [15, 10] } });
    await expect(enforceMfaPolicy(admin)).resolves.toBeUndefined();
  });

  it("does not block when the policy setting cannot be read", async () => {
    findUnique.mockRejectedValue(new Error("db down"));
    await expect(enforceMfaPolicy(user)).resolves.toBeUndefined();
  });
});
