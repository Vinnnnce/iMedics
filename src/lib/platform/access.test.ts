import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  findPolicies: vi.fn(),
  findFacilityMembership: vi.fn(),
  findFacilityMemberships: vi.fn(),
  findSubscription: vi.fn(),
  findFacility: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    platformPolicy: { findMany: mocks.findPolicies },
    facilityStaff: { findFirst: mocks.findFacilityMembership, findMany: mocks.findFacilityMemberships },
    doctorSubscription: { findFirst: mocks.findSubscription },
    labStaffProfile: { findUnique: mocks.findFacility },
  },
}));

import { enforceRequestPolicy, policyActionForRequest } from "./access";

const user = {
  id: "10000000-0000-4000-8000-000000000001",
  accountType: "DOCTOR",
  role: "DOCTOR",
  country: "NG",
} as User;

describe("request service policy enforcement", () => {
  let policies: { resource: string; mode: string; rules: object; key?: string; revision?: number }[];

  beforeEach(() => {
    policies = [];
    mocks.findPolicies.mockReset().mockImplementation(async ({ where }: { where: { resource: { in: string[] } } }) => (
      policies.filter((policy) => where.resource.in.includes(policy.resource)).map((policy, index) => ({ key: `test-${index}`, revision: 1, ...policy }))
    ));
    mocks.findFacilityMembership.mockReset();
    mocks.findFacilityMemberships.mockReset().mockResolvedValue([]);
    mocks.findSubscription.mockReset().mockResolvedValue(null);
    mocks.findFacility.mockReset();
  });

  it("keeps historical service records readable but blocks new workflow actions", async () => {
    policies = [{ resource: "INDIVIDUAL_DOCTOR", mode: "DISABLED", rules: {} }];

    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/appointments"))).resolves.toBeUndefined();
    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/appointments", { method: "POST" })))
      .rejects.toMatchObject({ status: 403 });
  });

  it("applies the central patient record switch to clinical workflow APIs", async () => {
    policies = [{ resource: "CENTRAL_PATIENT_RECORD", mode: "DISABLED", rules: {} }];

    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/lab-orders", { method: "POST" })))
      .rejects.toMatchObject({ status: 403 });
  });

  it("uses the selected facility service rather than the staff member's personal account type", async () => {
    policies = [{ resource: "HOSPITAL", mode: "DISABLED", rules: {} }];

    await expect(enforceRequestPolicy(
      user,
      new Request("https://imedics.test/api/facility/his/admissions", { method: "POST" }),
      "20000000-0000-4000-8000-000000000002",
      "HOSPITAL",
    )).rejects.toMatchObject({ status: 403 });
  });

  it("classifies approval, signing, download, and ordinary create actions separately", () => {
    expect(policyActionForRequest("/api/lab-results/123/release", "POST")).toBe("APPROVE");
    expect(policyActionForRequest("/api/documents/123/action", "POST", "sign")).toBe("SIGN");
    expect(policyActionForRequest("/api/patient/documents/123/pdf", "GET")).toBe("DOWNLOAD");
    expect(policyActionForRequest("/api/appointments", "POST")).toBe("CREATE");
    expect(policyActionForRequest("/api/documents/123/files", "POST")).toBe("CREATE");
    expect(policyActionForRequest("/api/documents/123/files", "HEAD")).toBe("DOWNLOAD");
    expect(policyActionForRequest("/api/documents/123/verify", "GET")).toBe("VIEW");
  });
  it("enforces the newest active revision rather than a future revision", async () => {
    policies = [
      { key: "patients", revision: 1, resource: "PATIENTS", mode: "DISABLED", rules: {} },
      { key: "patients", revision: 2, resource: "PATIENTS", mode: "ENABLED", rules: { startsAt: "2999-01-01T00:00:00Z" } },
    ];
    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/facility/his/registration", { method: "POST" })))
      .rejects.toMatchObject({ status: 403 });
  });
  it("blocks mapped billing writes while preserving reads", async () => {
    policies = [{ resource: "BILLING", mode: "DISABLED", rules: {} }];
    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/facility/his/billing/invoices"))).resolves.toBeUndefined();
    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/facility/his/billing/invoices", { method: "POST" }))).rejects.toMatchObject({ status: 403 });
  });
  it("enforces both AI and clinical module policies on shared workflows", async () => {
    for (const resource of ["AI", "NURSING"]) {
      policies = [{ resource, mode: "DISABLED", rules: {} }];
      await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/facility/his/ai/nursing", { method: "POST" }))).rejects.toMatchObject({ status: 403 });
    }
  });
  it("does not let an enabled global switch override another restriction", async () => {
    policies = [
      { key: "global-switch.PATIENTS", resource: "PATIENTS", mode: "ENABLED", rules: {} },
      { key: "patient-restriction", resource: "PATIENTS", mode: "DISABLED", rules: {} },
    ];
    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/patients", { method: "POST" }))).rejects.toMatchObject({ status: 403 });
  });
  it("uses the active facility instead of the doctor's personal service for facility requests", async () => {
    policies = [{ resource: "INDIVIDUAL_DOCTOR", mode: "DISABLED", rules: {} }];
    mocks.findFacilityMemberships.mockResolvedValue([{
      id: "staff-id", status: "ACTIVE", accessLevel: "STANDARD", facility: { id: "facility-id", kind: "HOSPITAL" },
    }]);
    mocks.findFacilityMembership.mockResolvedValue({ facilityRole: "DOCTOR", facility: { kind: "HOSPITAL" } });
    await expect(enforceRequestPolicy(user, new Request("https://imedics.test/api/facility/his/registration", { method: "POST" }))).resolves.toBeUndefined();
  });
  it("uses a remembered facility when the user has several memberships", async () => {
    const facilityId = "20000000-0000-4000-8000-000000000002";
    policies = [{ resource: "HOSPITAL", mode: "DISABLED", rules: {} }];
    mocks.findFacilityMemberships.mockResolvedValue([
      { id: "staff-1", status: "ACTIVE", accessLevel: "STANDARD", facility: { id: "10000000-0000-4000-8000-000000000001", kind: "PHARMACY" } },
      { id: "staff-2", status: "ACTIVE", accessLevel: "STANDARD", facility: { id: facilityId, kind: "HOSPITAL" } },
    ]);
    mocks.findFacilityMembership.mockResolvedValue({ facilityRole: "DOCTOR", facility: { kind: "HOSPITAL" } });
    const req = new Request("https://imedics.test/api/facility/his/registration", { method: "POST", headers: { cookie: `m1905_facility=${facilityId}` } });
    await expect(enforceRequestPolicy(user, req)).rejects.toMatchObject({ status: 403 });
  });
});
