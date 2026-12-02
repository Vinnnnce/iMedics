/** Department tree with census roll-ups. Pure so it can be unit-tested; counts include all descendants. */
export interface DepartmentRow { id: string; name: string; code: string | null; parentId: string | null; active: boolean; leadStaffId: string | null; deputyStaffId: string | null; sortOrder: number }
export interface RollUp { wards: number; beds: number; occupied: number; available: number; blocked: number; staff: number }
export interface DepartmentNode extends DepartmentRow { depth: number; own: RollUp; total: RollUp; children: DepartmentNode[] }

const BLOCKED = new Set(["BLOCKED", "MAINTENANCE", "ISOLATION", "OUT_OF_SERVICE"]);
const empty = (): RollUp => ({ wards: 0, beds: 0, occupied: 0, available: 0, blocked: 0, staff: 0 });
const add = (a: RollUp, b: RollUp): RollUp => ({ wards: a.wards + b.wards, beds: a.beds + b.beds, occupied: a.occupied + b.occupied, available: a.available + b.available, blocked: a.blocked + b.blocked, staff: a.staff + b.staff });

export function buildDepartmentTree(
  departments: readonly DepartmentRow[],
  wards: readonly { departmentId: string | null }[],
  beds: readonly { departmentId: string | null; status: string }[],
  staff: readonly { departmentId: string | null; count: number }[],
): { roots: DepartmentNode[]; unassigned: RollUp } {
  const own = new Map<string, RollUp>(departments.map((d) => [d.id, empty()]));
  const unassigned = empty();
  const slot = (id: string | null) => (id && own.get(id)) || unassigned;
  for (const w of wards) slot(w.departmentId).wards += 1;
  for (const b of beds) {
    const r = slot(b.departmentId);
    r.beds += 1;
    if (b.status === "OCCUPIED") r.occupied += 1;
    else if (b.status === "AVAILABLE") r.available += 1;
    else if (BLOCKED.has(b.status)) r.blocked += 1;
  }
  for (const s of staff) slot(s.departmentId).staff += s.count;

  const nodes = new Map<string, DepartmentNode>(departments.map((d) => [d.id, { ...d, depth: 1, own: own.get(d.id)!, total: own.get(d.id)!, children: [] }]));
  const roots: DepartmentNode[] = [];
  for (const d of departments) {
    const node = nodes.get(d.id)!;
    const parent = d.parentId ? nodes.get(d.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  const finish = (node: DepartmentNode, depth: number, seen: Set<string>): RollUp => {
    if (seen.has(node.id)) return node.own; // defensive: a cycle would otherwise recurse forever
    seen.add(node.id);
    node.depth = depth;
    node.total = node.children.reduce((sum, child) => add(sum, finish(child, depth + 1, seen)), node.own);
    return node.total;
  };
  for (const root of roots) finish(root, 1, new Set());
  return { roots, unassigned };
}
