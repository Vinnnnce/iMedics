"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

interface Result { allowed: boolean; label: string; reason: string }

/** Ask "can this person do this?" and get the same answer the system enforces, with the reason. */
export function PermissionSimulator({ staff, permissions }: { staff: { id: string; label: string }[]; permissions: { value: string; label: string }[] }) {
  const [staffId, setStaffId] = useState("");
  const [permission, setPermission] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selectClass = "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm";

  return (
    <form className="space-y-3" aria-label="Permission simulator" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null); setResult(null);
      try { setResult(await apiClient.get<Result>(`/facility/access-review/simulate?staffId=${staffId}&permission=${permission}`)); }
      catch (err) { setError(err instanceof Error ? err.message : "Could not check"); }
      finally { setBusy(false); }
    }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1"><label htmlFor="sim-staff" className="text-xs text-muted-foreground">Person</label>
          <select id="sim-staff" required className={selectClass} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">Choose a person</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></div>
        <div className="space-y-1"><label htmlFor="sim-perm" className="text-xs text-muted-foreground">Permission</label>
          <select id="sim-perm" required className={selectClass} value={permission} onChange={(e) => setPermission(e.target.value)}>
            <option value="">Choose a permission</option>{permissions.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
      </div>
      <Button type="submit" variant="outline" className="rounded-xl" disabled={busy || !staffId || !permission}>Check</Button>
      {result && <p role="status" className={`text-sm ${result.allowed ? "" : "text-destructive"}`}><span className="font-semibold">{result.allowed ? "Can: " : "Cannot: "}{result.label}.</span> {result.reason}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
