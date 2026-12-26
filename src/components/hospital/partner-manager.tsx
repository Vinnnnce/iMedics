"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sendJson, useApi } from "./use-api";

interface Partner { id: string; name: string; kind: string; relationship: string; operatingStatus: string; connections: { status: string; scopes: Record<string, boolean>; integrationMode: string }[] }
const SCOPES = ["ORDERS", "RESULTS", "PRESCRIPTIONS", "INVOICES", "STATUS_UPDATES", "IMAGING_STUDIES"] as const;

/** External pharmacies, laboratories and diagnostic centres: register, invite, set sharing scopes, activate, suspend or revoke. */
export function PartnerManager() {
  const partners = useApi<{ partners: Partner[] }>("/api/facility/partners");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", kind: "LABORATORY", relationship: "CONTRACTED_PROVIDER" });

  async function call(url: string, method: string, body?: unknown, success?: string) {
    const r = await sendJson(url, method, body);
    setError(r.ok ? null : String(r.data.error));
    setNote(r.ok ? success ?? (r.data.inviteUrl ? `E-mail could not be sent. Share this one-time link: ${r.data.inviteUrl}` : null) : null);
    partners.reload();
  }
  const add = () => call("/api/facility/partners", "POST", form, "Partner added. No data is shared until a connection is accepted and activated.");
  const invite = (id: string) => { const email = window.prompt("E-mail of the partner's authorised administrator:"); if (email) void call(`/api/facility/partners/${id}/connection`, "POST", { email }, "Invitation sent."); };
  const setStatus = (id: string, status: string) => { const reason = status === "ACTIVE" ? undefined : window.prompt("Reason (recorded):"); if (status === "ACTIVE" || reason) void call(`/api/facility/partners/${id}/connection`, "PATCH", { status, reason }); };
  const toggleScope = (p: Partner, scope: string) => call(`/api/facility/partners/${p.id}/connection`, "PATCH", { scopes: { ...p.connections[0]?.scopes, [scope]: !p.connections[0]?.scopes?.[scope] } });

  return (
    <div className="space-y-4" data-testid="partner-manager">
      {(partners.error || error) && <p role="alert" className="text-sm text-destructive">{partners.error ?? error}</p>}
      {partners.loading && <p role="status" className="text-sm text-muted-foreground">Loading partner organisations…</p>}
      {note && <p className="break-all text-sm">{note}</p>}
      <Card>
        <CardHeader><CardTitle className="text-sm">Add a partner organisation</CardTitle></CardHeader>
        <CardContent>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Organisation name" className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm" aria-label="Organisation name" />
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="rounded-md border border-input bg-background px-2 text-sm" aria-label="Kind"><option>LABORATORY</option><option>DIAGNOSTIC</option><option>PHARMACY</option><option>OTHER</option></select>
            <select value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })} className="rounded-md border border-input bg-background px-2 text-sm" aria-label="Relationship"><option>OWNED_DEPARTMENT</option><option>BRANCH</option><option>SUBSIDIARY</option><option>CONTRACTED_PROVIDER</option><option>REFERRAL_PARTNER</option><option>OTHER</option></select>
            <Button type="submit" size="sm" disabled={form.name.trim().length < 2}>Add</Button>
          </form>
        </CardContent>
      </Card>
      {partners.data?.partners.length === 0 && <p className="text-sm text-muted-foreground">No partner organisations yet.</p>}
      {partners.data?.partners.map((p) => {
        const c = p.connections[0];
        return (
          <Card key={p.id}>
            <CardHeader className="pb-2"><CardTitle className="text-sm">{p.name} <span className="text-xs font-normal text-muted-foreground">{p.kind.toLowerCase()} · {p.relationship.toLowerCase().replace(/_/g, " ")} · connection: {(c?.status ?? "none").toLowerCase()}</span></CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {(!c || ["EXPIRED", "DECLINED"].includes(c.status)) && <Button size="sm" onClick={() => invite(p.id)}>Invite administrator</Button>}
              {c && ["ACCEPTED", "ACTIVE", "SUSPENDED"].includes(c.status) && (
                <>
                  <div className="flex flex-wrap gap-3" role="group" aria-label="Sharing scopes">
                    {SCOPES.map((s) => <label key={s} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={Boolean(c.scopes?.[s])} onChange={() => toggleScope(p, s)} />{s.replace(/_/g, " ").toLowerCase()}</label>)}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {c.status !== "ACTIVE" && <Button size="sm" onClick={() => setStatus(p.id, "ACTIVE")}>Activate</Button>}
                    {c.status === "ACTIVE" && <Button size="sm" variant="outline" onClick={() => setStatus(p.id, "SUSPENDED")}>Suspend</Button>}
                    <Button size="sm" variant="ghost" onClick={() => setStatus(p.id, "REVOKED")}>Revoke</Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
