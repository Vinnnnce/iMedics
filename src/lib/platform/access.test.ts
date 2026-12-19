import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  findPolicies: vi.fn(),
  findFacilityMembership: vi.fn(),
  findSubscription: vi.fn(),
  findFacility: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    platformPolicy: { findMany: mocks.findPolicies },
    facilityStaff: { findFirst: mocks.findFacilityMembership },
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
  let policies: { resource: string; mode: string; rules: object }[];

  beforeEach(() => {
    policies = [];
    mocks.findPolicies.mockReset().mockImplementation(async ({ where }: { where: { resource: { in: string[] } } }) => (
      policies.filter((policy) => where.resource.in.includes(policy.resource))
    ));
    mocks.findFacilityMembership.mockReset();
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
  });
});
