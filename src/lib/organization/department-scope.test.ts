import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  admissionDepartmentFilter,
  activeAppointmentDepartmentIds,
  assertWardInDepartmentScope,
  assertDepartmentInScope,
  departmentNamesWithinScope,
  effectiveDepartmentAccessLevel,
  effectiveDepartmentScope,
  wardsInDepartmentScope,
} from "./department-scope";

describe("effective department scope", () => {
  it("uses only current appointment departments for department heads", () => {
    expect(effectiveDepartmentScope({
      role: "DEPARTMENT_HEAD",
      accessLevel: "FULL",
      assignedDepartmentIds: ["stale-assignment"],
      appointmentDepartmentIds: ["active-department"],
    })).toEqual(["active-department"]);
    expect(effectiveDepartmentScope({
      role: "DEPARTMENT_HEAD",
      accessLevel: "FULL",
      assignedDepartmentIds: ["stale-assignment"],
      appointmentDepartmentIds: [],
    })).toEqual([]);
  });

  it("keeps explicitly limited non-head staff within assigned departments", () => {
    expect(effectiveDepartmentScope({
      role: "DOCTOR",
      accessLevel: "DEPARTMENT",
      assignedDepartmentIds: ["department-a", "department-a"],
      appointmentDepartmentIds: ["department-b"],
    })).toEqual(["department-a"]);
  });

  it("does not turn appointments into new permissions or scopes for other access levels", () => {
    expect(effectiveDepartmentScope({
      role: "DOCTOR",
      accessLevel: "STANDARD",
      assignedDepartmentIds: [],
      appointmentDepartmentIds: ["department-a"],
    })).toBeNull();
    expect(effectiveDepartmentAccessLevel("DEPARTMENT_HEAD", "NONE")).toBe("NONE");
    expect(effectiveDepartmentAccessLevel("DEPARTMENT_HEAD", "LIMITED")).toBe("LIMITED");
    expect(effectiveDepartmentAccessLevel("DEPARTMENT_HEAD", "FULL")).toBe("DEPARTMENT");
    expect(effectiveDepartmentScope({
      role: "DEPARTMENT_HEAD",
      accessLevel: "LIMITED",
      assignedDepartmentIds: [],
      appointmentDepartmentIds: ["department-a"],
    })).toEqual([]);
  });

  it("includes active child departments under an appointed department", async () => {
    const appointmentQuery = vi.spyOn(prisma.staffAppointment, "findMany").mockResolvedValue([
      { position: { departmentId: "department-a" } },
    ] as never);
    const departmentQuery = vi.spyOn(prisma.facilityDepartment, "findMany").mockResolvedValue([
      { id: "department-a", parentId: null },
      { id: "department-b", parentId: "department-a" },
      { id: "department-c", parentId: "department-b" },
      { id: "department-outside", parentId: null },
    ] as never);
    const now = new Date("2026-03-01T12:00:00Z");

    await expect(activeAppointmentDepartmentIds("facility-a", "staff-a", now))
      .resolves.toEqual(["department-a", "department-b", "department-c"]);
    expect(appointmentQuery).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        facilityId: "facility-a",
        staffId: "staff-a",
        effectiveAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      }),
    }));
    appointmentQuery.mockRestore();
    departmentQuery.mockRestore();
  });

  it("rejects unassigned and out-of-scope departments without revealing them", () => {
    expect(() => assertDepartmentInScope(["department-a"], "department-a")).not.toThrow();
    expect(() => assertDepartmentInScope(["department-a"], "department-b")).toThrow("Department not found");
    expect(() => assertDepartmentInScope(["department-a"], null)).toThrow("Department not found");
    expect(() => assertDepartmentInScope(null, null)).not.toThrow();
  });

  it("limits ward and admission queries to departments in scope", async () => {
    const wardQuery = vi.spyOn(prisma.ward, "findMany").mockResolvedValue([
      { id: "ward-a", name: "Medical Ward" },
    ] as never);
    const wards = await wardsInDepartmentScope("facility-a", ["department-a"]);
    expect(wardQuery).toHaveBeenCalledWith({
      where: { facilityId: "facility-a", departmentId: { in: ["department-a"] } },
      select: { id: true, name: true },
    });
    expect(admissionDepartmentFilter(wards)).toEqual({
      OR: [
        { currentWardId: { in: ["ward-a"] } },
        { currentWardId: null, ward: { in: ["Medical Ward"] } },
      ],
    });
    expect(admissionDepartmentFilter(null)).toEqual({});
    expect(admissionDepartmentFilter([])).toEqual({ id: { in: [] } });
    wardQuery.mockRestore();
  });

  it("rejects wards outside the assigned departments", async () => {
    const wardQuery = vi.spyOn(prisma.ward, "findFirst").mockResolvedValue(null);
    await expect(assertWardInDepartmentScope("facility-a", ["department-a"], "ward-b"))
      .rejects.toThrow("Ward not found");
    expect(wardQuery).toHaveBeenCalledWith({
      where: { id: "ward-b", facilityId: "facility-a", departmentId: { in: ["department-a"] } },
      select: { id: true },
    });
    wardQuery.mockRestore();
  });

  it("only allows approval records explicitly labelled for scoped departments", () => {
    expect(departmentNamesWithinScope(["Cardiology", " cardiac   surgery "], ["cardiology", "Cardiac Surgery"])).toBe(true);
    expect(departmentNamesWithinScope([], ["Cardiology"])).toBe(false);
    expect(departmentNamesWithinScope(["General", "Cardiology"], ["Cardiology"])).toBe(false);
  });
});
