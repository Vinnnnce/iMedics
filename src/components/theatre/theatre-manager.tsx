"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api, inputClass } from "@/components/his/use-api";

interface Theatre {
  id: string; name: string; code: string | null; location: string | null; status: string;
  equipment: string[]; active: boolean; departmentId: string | null;
  _count?: { operations: number };
}

const STATUSES = ["AVAILABLE", "IN_USE", "CLEANING", "MAINTENANCE", "RESERVED"];

export function TheatreManager({ canManage }: { canManage: boolean }) {
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ id: "", name: "", code: "", location: "", status: "AVAILABLE", equipment: "", departmentId: "", active: true });

  const load = () => api<{ theatres: Theatre[] }>("/api/facility/theatres").then((r) => setTheatres(r.theatres)).catch((e) => setError(e instanceof Error ? e.message : "Failed"));
  useEffect(() => {
    void load();
    api<{ departments: { id: string; name: string }[] }>("/api/facility/operations/options").then((r) => setDepartments(r.departments)).catch(() => null);
  }, []);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api("/api/facility/theatres", {
        body: {
          ...(form.id ? { id: form.id } : {}),
          name: form.name,
          code: form.code || undefined,
          location: form.location || undefined,
          status: form.status,
          equipment: form.equipment.split(",").map((s) => s.trim()).filter(Boolean),
          departmentId: form.departmentId || null,
          active: form.active,
        },
      });
      setForm({ id: "", name: "", code: "", location: "", status: "AVAILABLE", equipment: "", departmentId: "", active: true });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs text-muted-foreground"><tr className="border-b"><th className="p-3">Theatre</th><th className="p-3">Location</th><th className="p-3">Status</th><th className="p-3">Active cases</th><th className="p-3">Equipment</th><th className="p-3" /></tr></thead>
          <tbody>
            {theatres.map((t) => (
              <tr key={t.id} className="border-b last:border-0">
                <td className="p-3"><span className="font-medium">{t.name}</span>{t.code ? <span className="text-xs text-muted-foreground"> · {t.code}</span> : null}{!t.active && <span className="ml-2 text-xs text-muted-foreground">inactive</span>}</td>
                <td className="p-3 text-xs">{t.location ?? "—"}</td>
                <td className="p-3 text-xs">{t.status.replace("_", " ").toLowerCase()}</td>
                <td className="p-3 text-xs">{t._count?.operations ?? 0}</td>
                <td className="p-3 text-xs">{t.equipment.join(", ") || "—"}</td>
                <td className="p-3 text-right">{canManage && <Button size="xs" variant="outline" onClick={() => setForm({ id: t.id, name: t.name, code: t.code ?? "", location: t.location ?? "", status: t.status, equipment: t.equipment.join(", "), departmentId: t.departmentId ?? "", active: t.active })}>Edit</Button>}</td>
              </tr>
            ))}
            {theatres.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-sm text-muted-foreground">No theatres yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {canManage && (
        <div className="grid gap-2 rounded-xl border bg-card p-4 md:grid-cols-3">
          <h2 className="text-sm font-semibold md:col-span-3">{form.id ? "Edit theatre" : "Add theatre"}</h2>
          <label className="text-xs">Name<input className={inputClass} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className="text-xs">Code<input className={inputClass} value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} /></label>
          <label className="text-xs">Location<input className={inputClass} value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} /></label>
          <label className="text-xs">Status<select className={inputClass} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>{STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></label>
          <label className="text-xs">Department<select className={inputClass} value={form.departmentId} onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}><option value="">Unassigned</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="text-xs">Equipment (comma separated)<input className={inputClass} value={form.equipment} onChange={(e) => setForm((f) => ({ ...f, equipment: e.target.value }))} /></label>
          <div className="flex items-end gap-2 md:col-span-3">
            <Button size="sm" disabled={busy || form.name.trim().length < 1} onClick={save}>{form.id ? "Save changes" : "Add theatre"}</Button>
            {form.id && <Button size="sm" variant="ghost" onClick={() => setForm({ id: "", name: "", code: "", location: "", status: "AVAILABLE", equipment: "", departmentId: "", active: true })}>Cancel</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
