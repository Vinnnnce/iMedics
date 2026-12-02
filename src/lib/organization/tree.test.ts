import { describe, expect, it } from "vitest";
import { buildDepartmentTree, type DepartmentRow } from "./tree";
import { assertDepthWithin } from "./security";

const dept = (id: string, parentId: string | null, name = id): DepartmentRow => ({ id, name, code: null, parentId, active: true, leadStaffId: null, deputyStaffId: null, sortOrder: 0 });

describe("buildDepartmentTree", () => {
  const departments = [dept("med", null), dept("card", "med"), dept("neuro", "med"), dept("surg", null)];
  it("rolls beds, wards and staff up through the hierarchy", () => {
    const { roots, unassigned } = buildDepartmentTree(
      departments,
      [{ departmentId: "card" }, { departmentId: "neuro" }, { departmentId: null }],
      [{ departmentId: "card", status: "OCCUPIED" }, { departmentId: "card", status: "AVAILABLE" }, { departmentId: "neuro", status: "MAINTENANCE" }, { departmentId: "med", status: "OCCUPIED" }, { departmentId: null, status: "AVAILABLE" }],
      [{ departmentId: "card", count: 3 }, { departmentId: "surg", count: 2 }],
    );
    const med = roots.find((r) => r.id === "med")!;
    expect(med.children.map((c) => c.id)).toEqual(["card", "neuro"]);
    expect(med.total).toEqual({ wards: 2, beds: 4, occupied: 2, available: 1, blocked: 1, staff: 3 });
    expect(med.own.beds).toBe(1);
    expect(med.children[0].depth).toBe(2);
    expect(roots.find((r) => r.id === "surg")!.total.staff).toBe(2);
    expect(unassigned).toMatchObject({ wards: 1, beds: 1, available: 1 });
  });
  it("survives a malformed cycle without recursing forever", () => {
    expect(() => buildDepartmentTree([dept("a", "b"), dept("b", "a")], [], [], [])).not.toThrow();
  });
});

describe("assertDepthWithin", () => {
  const rows = [{ id: "a", parentId: null }, { id: "b", parentId: "a" }, { id: "c", parentId: "b" }, { id: "x", parentId: null }, { id: "y", parentId: "x" }];
  it("allows nesting up to the limit and refuses beyond it", () => {
    expect(() => assertDepthWithin(null, "b", rows, 4)).not.toThrow(); // new node at depth 3
    expect(() => assertDepthWithin(null, "c", rows, 3)).toThrow(/at most 3/); // would be depth 4
  });
  it("counts the moved subtree's own height", () => {
    expect(() => assertDepthWithin("a", "y", rows, 5)).not.toThrow(); // x > y > a > b > c = 5
    expect(() => assertDepthWithin("a", "y", rows, 4)).toThrow();
  });
});
