"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, inputClass, textareaClass } from "@/components/his/use-api";

interface Version {
  id: string; version: number; monthlyPrice: string; annualPrice: string | null; currency: string;
  status: string; effectiveFrom: string | null; publishedAt: string | null; reason: string | null; createdAt: string;
  snapshot: Record<string, unknown>;
}
interface Plan {
  id: string; code: string; name: string; audience: "DOCTOR" | "FACILITY"; description: string | null;
  monthlyPrice: string; annualPrice: string | null; currency: string; trialDays: number;
  billingInterval: string; consultationAllowance: number | null; featureList: string[]; addons: string[];
  limits: Record<string, unknown> | null; recommended: boolean; promoLabel: string | null;
  status: string; active: boolean; version: number; sortOrder: number; effectiveFrom: string | null;
  pricingVersions: Version[];
  _count: { subscriptions: number; facilitySubscriptions: number };
}

const money = (value: string | number, currency: string) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(value));

const emptyForm = { code: "", name: "", audience: "FACILITY", description: "", monthlyPrice: "", annualPrice: "", currency: "NGN", trialDays: 0, consultationAllowance: 0, billingInterval: "MONTHLY", featureList: "", sortOrder: 0, promoLabel: "" };

export function PricingManager({ initialPlans }: { initialPlans: Plan[] }) {
  const [plans, setPlans] = useState<Plan[]>(initialPlans);
  const [selectedId, setSelectedId] = useState<string | null>(initialPlans[0]?.id ?? null);
  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ monthlyPrice: "", annualPrice: "", trialDays: "", consultationAllowance: "", effectiveFrom: "", reason: "" });
  const [meta, setMeta] = useState({ name: "", description: "", featureList: "", recommended: false, promoLabel: "" });
  const [sim, setSim] = useState({ customers: 100, discountPct: 0, monthlyPrice: "", annualPrice: "" });
  const [simResult, setSimResult] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(() => plans.find((p) => p.id === selectedId) ?? null, [plans, selectedId]);

  const reload = async () => {
    const data = await api<{ plans: Plan[] }>("/api/admin/pricing/plans");
    setPlans(data.plans);
  };

  // Reset the editor fields whenever the selected plan (or its refreshed server copy) changes. Done while
  // rendering, with a guard, rather than in an effect, so the form never paints stale values first.
  const [syncedFrom, setSyncedFrom] = useState<Plan | null>(null);
  if (selected && selected !== syncedFrom) {
    setSyncedFrom(selected);
    setMeta({ name: selected.name, description: selected.description ?? "", featureList: selected.featureList.join("\n"), recommended: selected.recommended, promoLabel: selected.promoLabel ?? "" });
    setDraft({ monthlyPrice: String(Number(selected.monthlyPrice)), annualPrice: selected.annualPrice ? String(Number(selected.annualPrice)) : "", trialDays: String(selected.trialDays), consultationAllowance: String(selected.consultationAllowance ?? 0), effectiveFrom: "", reason: "" });
    setSim((prev) => ({ ...prev, monthlyPrice: String(Number(selected.monthlyPrice)), annualPrice: selected.annualPrice ? String(Number(selected.annualPrice)) : "", customers: selected._count.subscriptions + selected._count.facilitySubscriptions || 100 }));
    setSimResult(null);
  }

  const run = async (fn: () => Promise<void>, success?: string) => {
    setBusy(true); setError(null); setMessage(null);
    try { await fn(); if (success) setMessage(success); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : "Request failed"); }
    finally { setBusy(false); }
  };

  const act = (planId: string, body: Record<string, unknown>) => run(async () => { await api(`/api/admin/pricing/plans/${planId}`, { body }); });

  return (
    <div className="space-y-4">
      {(error || message) && (
        <p role={error ? "alert" : "status"} className={`rounded-lg border p-2 text-sm ${error ? "border-destructive/40 bg-destructive/5 text-destructive" : "border-emerald-300 bg-emerald-50 text-emerald-900"}`}>{error ?? message}</p>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Plans</h2>
        <Button size="sm" variant="outline" onClick={() => setCreating((c) => !c)}>{creating ? "Close" : "New plan"}</Button>
      </div>

      {creating && (
        <Card><CardContent className="grid gap-2 p-4 md:grid-cols-3">
          <label className="text-xs">Code<input className={inputClass} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
          <label className="text-xs">Name<input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="text-xs">Audience<select className={inputClass} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}><option value="FACILITY">Facility</option><option value="DOCTOR">Doctor</option></select></label>
          <label className="text-xs">Monthly price<input type="number" className={inputClass} value={form.monthlyPrice} onChange={(e) => setForm({ ...form, monthlyPrice: e.target.value })} /></label>
          <label className="text-xs">Annual price<input type="number" className={inputClass} value={form.annualPrice} onChange={(e) => setForm({ ...form, annualPrice: e.target.value })} /></label>
          <label className="text-xs">Currency<input className={inputClass} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></label>
          <label className="text-xs">Trial days<input type="number" className={inputClass} value={form.trialDays} onChange={(e) => setForm({ ...form, trialDays: Number(e.target.value) })} /></label>
          <label className="text-xs">Consultation allowance<input type="number" className={inputClass} value={form.consultationAllowance} onChange={(e) => setForm({ ...form, consultationAllowance: Number(e.target.value) })} /></label>
          <label className="text-xs">Billing<select className={inputClass} value={form.billingInterval} onChange={(e) => setForm({ ...form, billingInterval: e.target.value })}><option>MONTHLY</option><option>ANNUAL</option><option>BOTH</option></select></label>
          <label className="text-xs md:col-span-3">Description<textarea rows={2} className={textareaClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <label className="text-xs md:col-span-3">Features (one per line)<textarea rows={4} className={textareaClass} value={form.featureList} onChange={(e) => setForm({ ...form, featureList: e.target.value })} /></label>
          <div className="md:col-span-3">
            <Button size="sm" disabled={busy || form.monthlyPrice === ""} onClick={() => run(async () => {
              await api("/api/admin/pricing/plans", { body: {
                code: form.code, name: form.name, audience: form.audience, description: form.description || undefined,
                monthlyPrice: Number(form.monthlyPrice), annualPrice: form.annualPrice ? Number(form.annualPrice) : null,
                currency: form.currency, trialDays: form.trialDays, consultationAllowance: form.consultationAllowance,
                billingInterval: form.billingInterval, featureList: form.featureList.split("\n").map((s) => s.trim()).filter(Boolean),
              } });
              setForm(emptyForm); setCreating(false);
            }, "Draft plan created. Add a price version and publish when ready.")}>Create draft plan</Button>
          </div>
        </CardContent></Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <ul className="divide-y rounded-xl border bg-card text-sm">
          {plans.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setSelectedId(p.id)} className={`w-full p-3 text-left hover:bg-muted ${selectedId === p.id ? "bg-muted" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{p.name}</span>
                  <Badge variant="outline">{p.status}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">{p.audience.toLowerCase()} · {money(p.monthlyPrice, p.currency)}/mo · v{p.version}</div>
                <div className="text-xs text-muted-foreground">{p._count.facilitySubscriptions + p._count.subscriptions} subscriber(s)</div>
              </button>
            </li>
          ))}
          {plans.length === 0 && <li className="p-4 text-sm text-muted-foreground">No plans yet.</li>}
        </ul>

        {selected ? (
          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle className="text-sm">Public listing — {selected.code}</CardTitle></CardHeader>
              <CardContent className="grid gap-2 md:grid-cols-2">
                <label className="text-xs">Name<input className={inputClass} value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></label>
                <label className="text-xs">Promotion label<input className={inputClass} value={meta.promoLabel} onChange={(e) => setMeta({ ...meta, promoLabel: e.target.value })} /></label>
                <label className="text-xs md:col-span-2">Description<textarea rows={2} className={textareaClass} value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></label>
                <label className="text-xs md:col-span-2">Feature bullets (one per line)<textarea rows={4} className={textareaClass} value={meta.featureList} onChange={(e) => setMeta({ ...meta, featureList: e.target.value })} /></label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={meta.recommended} onChange={(e) => setMeta({ ...meta, recommended: e.target.checked })} /> Mark as recommended</label>
                <div className="flex items-end">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => {
                    await api(`/api/admin/pricing/plans/${selected.id}`, { method: "PATCH", body: {
                      name: meta.name, description: meta.description || null, promoLabel: meta.promoLabel || null,
                      featureList: meta.featureList.split("\n").map((s) => s.trim()).filter(Boolean), recommended: meta.recommended,
                      reason: "Marketing metadata update",
                    } });
                  }, "Listing updated.")}>Save listing</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-sm">Price version</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-muted-foreground">Live price {money(selected.monthlyPrice, selected.currency)} per month. Changing a price creates a draft version; publishing it never alters the billing of existing subscribers — they stay on the version they bought until you migrate them.</p>
                <div className="grid gap-2 md:grid-cols-3">
                  <label className="text-xs">Monthly<input type="number" className={inputClass} value={draft.monthlyPrice} onChange={(e) => setDraft({ ...draft, monthlyPrice: e.target.value })} /></label>
                  <label className="text-xs">Annual<input type="number" className={inputClass} value={draft.annualPrice} onChange={(e) => setDraft({ ...draft, annualPrice: e.target.value })} /></label>
                  <label className="text-xs">Effective from<input type="date" className={inputClass} value={draft.effectiveFrom} onChange={(e) => setDraft({ ...draft, effectiveFrom: e.target.value })} /></label>
                  <label className="text-xs">Trial days<input type="number" className={inputClass} value={draft.trialDays} onChange={(e) => setDraft({ ...draft, trialDays: e.target.value })} /></label>
                  <label className="text-xs">Consultation allowance<input type="number" className={inputClass} value={draft.consultationAllowance} onChange={(e) => setDraft({ ...draft, consultationAllowance: e.target.value })} /></label>
                  <label className="text-xs">Reason<input className={inputClass} value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} /></label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={busy || draft.reason.trim().length < 5} onClick={() => act(selected.id, { action: "save-draft", monthlyPrice: Number(draft.monthlyPrice), annualPrice: draft.annualPrice ? Number(draft.annualPrice) : null, trialDays: Number(draft.trialDays), consultationAllowance: Number(draft.consultationAllowance), reason: draft.reason })}>Save draft version</Button>
                  <Button size="sm" disabled={busy || draft.reason.trim().length < 5} onClick={() => act(selected.id, { action: "publish", monthlyPrice: Number(draft.monthlyPrice), effectiveFrom: draft.effectiveFrom || undefined, reason: draft.reason })}>Publish price change</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(selected.id, { action: selected.status === "ARCHIVED" ? "restore" : "archive", reason: "Administrative status change" })}>{selected.status === "ARCHIVED" ? "Restore plan" : "Archive plan"}</Button>
                </div>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[560px] text-xs">
                    <thead className="text-left text-muted-foreground"><tr className="border-b"><th className="p-2">Version</th><th className="p-2">Monthly</th><th className="p-2">Annual</th><th className="p-2">Status</th><th className="p-2">Effective</th><th className="p-2">Reason</th></tr></thead>
                    <tbody>
                      {selected.pricingVersions.map((v) => (
                        <tr key={v.id} className="border-b last:border-0">
                          <td className="p-2">v{v.version}</td>
                          <td className="p-2">{money(v.monthlyPrice, v.currency)}</td>
                          <td className="p-2">{v.annualPrice ? money(v.annualPrice, v.currency) : "—"}</td>
                          <td className="p-2">{v.status}</td>
                          <td className="p-2">{v.effectiveFrom ? new Date(v.effectiveFrom).toLocaleDateString("en-GB") : "—"}</td>
                          <td className="p-2 text-muted-foreground">{v.reason ?? "—"}</td>
                        </tr>
                      ))}
                      {selected.pricingVersions.length === 0 && <tr><td colSpan={6} className="p-3 text-muted-foreground">No versions yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-sm">Revenue simulator</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <div className="grid gap-2 md:grid-cols-3">
                  <label className="text-xs">Customers<input type="number" className={inputClass} value={sim.customers} onChange={(e) => setSim({ ...sim, customers: Number(e.target.value) })} /></label>
                  <label className="text-xs">Discount %<input type="number" className={inputClass} value={sim.discountPct} onChange={(e) => setSim({ ...sim, discountPct: Number(e.target.value) })} /></label>
                  <label className="text-xs">Monthly price<input type="number" className={inputClass} value={sim.monthlyPrice} onChange={(e) => setSim({ ...sim, monthlyPrice: e.target.value })} /></label>
                </div>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => {
                  const result = await api<Record<string, unknown>>("/api/admin/pricing/simulate", { body: {
                    planId: selected.id, customers: sim.customers, discountPct: sim.discountPct,
                    monthlyPrice: sim.monthlyPrice ? Number(sim.monthlyPrice) : undefined,
                    annualPrice: sim.annualPrice ? Number(sim.annualPrice) : undefined,
                  } });
                  setSimResult(result);
                })}>Run simulation</Button>
                {simResult && (
                  <pre className="overflow-x-auto rounded-lg bg-muted p-2 text-xs">{JSON.stringify(simResult, null, 2)}</pre>
                )}
              </CardContent>
            </Card>
          </div>
        ) : <p className="text-sm text-muted-foreground">Select a plan to manage it.</p>}
      </div>
    </div>
  );
}
