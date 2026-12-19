import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    admission: { findFirst: vi.fn() },
    ward: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/staff-access", () => ({
  assertStaffCanReachPatient: vi.fn(),
}));

import { assertStaffCanReachPatient } from "@/lib/staff-access";
import { prisma } from "@/lib/prisma";
import { assertRequestPatientScope } from "./patient-scope";

const membership = {
  staffId: "staff-a",
  facilityId: "facility-a",
  accessLevel: "DEPARTMENT" as const,
  departmentIds: ["department-a"],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("department-scoped patient collection access", () => {
  it("allows only collection routes that enforce appointment department filters", async () => {
    await expect(assertRequestPatientScope(
      membership,
      new Request("https://care.example/api/facility/admissions"),
    )).resolves.toBeUndefined();
    expect(assertStaffCanReachPatient).not.toHaveBeenCalled();

    await expect(assertRequestPatientScope(
      membership,
      new Request("https://care.example/api/facility/his/nursing/tasks"),
    )).resolves.toBeUndefined();
  });

  it("still requires a patient scope on other clinical collections and empty appointments", async () => {
    await expect(assertRequestPatientScope(
      membership,
      new Request("https://care.example/api/facility/his/nursing/observations"),
    )).rejects.toThrow("Select an assigned patient");

    await expect(assertRequestPatientScope(
      { ...membership, departmentIds: [] },
      new Request("https://care.example/api/facility/admissions"),
    )).rejects.toThrow("Select an assigned patient");
  });

  it("resolves scoped nursing assignments through the assigned admission", async () => {
    vi.mocked(prisma.ward.findMany).mockResolvedValue([{ id: "ward-a", name: "Medical Ward" }] as never);
    vi.mocked(prisma.admission.findFirst).mockResolvedValue({ patientId: "patient-a" } as never);
    const request = new Request("https://care.example/api/facility/his/nursing/assignments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ admissionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }),
    });

    await expect(assertRequestPatientScope(membership, request)).resolves.toBeUndefined();
    expect(prisma.admission.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        facilityId: "facility-a",
        status: "ACTIVE",
      }),
    }));
    expect(assertStaffCanReachPatient).toHaveBeenCalledWith(membership, "patient-a");
  });
});
