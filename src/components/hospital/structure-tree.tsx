"use client";

import { Card, CardContent } from "@/components/ui/card";
import { useApi } from "./use-api";

interface Roll { wards: number; beds: number; occupied: number; available: number; blocked: number; staff: number }
interface Node { id: string; name: string; code: string | null; active: boolean; depth: number; total: Roll; children: Node[] }

function Row({ node }: { node: Node }) {
  return (
    <li>
      <div className="flex flex-wrap items-baseline gap-x-3 rounded-md px-2 py-1 text-sm hover:bg-muted" style={{ paddingLeft: `${node.depth * 12}px` }}>
        <span className="font-medium">{node.name}{node.code ? ` (${node.code})` : ""}{node.active ? "" : " — inactive"}</span>
        <span className="text-xs text-muted-foreground">{node.total.wards} ward(s) · {node.total.occupied}/{node.total.beds} beds occupied · {node.total.staff} staff</span>
      </div>
      {node.children.length > 0 && <ul>{node.children.map((c) => <Row key={c.id} node={c} />)}</ul>}
    </li>
  );
}

/** Hospital → Department → Subdepartment, with ward, bed and staff roll-ups that include all descendants. */
export function StructureTree() {
  const tree = useApi<{ departments: Node[]; unassigned: Roll }>("/api/facility/departments/tree");
  return (
    <Card data-testid="structure-tree"><CardContent className="pt-4">
      {tree.error && <p role="alert" className="text-sm text-destructive">{tree.error}</p>}
      {tree.loading && <p role="status" className="text-sm text-muted-foreground">Loading departments…</p>}
      {tree.data?.departments.length === 0 && <p className="text-sm text-muted-foreground">No departments yet.</p>}
      <ul>{tree.data?.departments.map((d) => <Row key={d.id} node={d} />)}</ul>
      {tree.data && (tree.data.unassigned.wards > 0 || tree.data.unassigned.beds > 0) && <p className="mt-3 text-xs text-muted-foreground">Not assigned to a department: {tree.data.unassigned.wards} ward(s), {tree.data.unassigned.beds} bed(s).</p>}
    </CardContent></Card>
  );
}
