"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sendJson, useApi } from "./use-api";

interface Rec { id: string; kind: string; summary: string; status: string; payload: { confidence?: string; explanation?: string; forecast?: { expectedUnits14d: number; low: number; high: number } } }
interface Answer { answer: string; rows: Record<string, unknown>[]; supported?: string[] }

/** Pharmacy recommendations (reorder, expiry risk, stock-out, anomalies) with the maths shown, plus plain-language inventory questions. */
export function InventoryInsights() {
  const recs = useApi<{ enabled: boolean; recommendations: Rec[]; notice: string }>("/api/facility/his/pharmacy/insights");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() { const r = await sendJson("/api/facility/his/pharmacy/insights", "POST"); setError(r.ok ? null : String(r.data.error)); recs.reload(); }
  async function decide(id: string, decision: string) {
    const reason = window.prompt("Reason for your decision (recorded):");
    if (!reason) return;
    const r = await sendJson(`/api/facility/his/pharmacy/insights/${id}`, "PATCH", { decision, reason });
    setError(r.ok ? null : String(r.data.error)); recs.reload();
  }
  async function ask() {
    const r = await sendJson("/api/facility/his/pharmacy/ask", "POST", { question });
    if (r.ok) { setAnswer(r.data as unknown as Answer); setError(null); } else setError(String(r.data.error));
  }

  return (
    <div className="space-y-4" data-testid="inventory-insights">
      {(recs.error || error) && <p role="alert" className="text-sm text-destructive">{recs.error ?? error}</p>}
      <Card>
        <CardHeader><CardTitle className="text-sm">Ask about your stock</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
            <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. What expires in the next 60 days?" className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm" aria-label="Inventory question" maxLength={300} />
            <Button type="submit" size="sm" disabled={question.trim().length < 3}>Ask</Button>
          </form>
          {answer && (
            <div className="text-sm" data-testid="ask-answer">
              <p>{answer.answer}</p>
              {answer.supported && <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{answer.supported.map((q) => <li key={q}>{q}</li>)}</ul>}
              {answer.rows.length > 0 && <pre className="mt-2 max-h-48 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(answer.rows.slice(0, 25), null, 1)}</pre>}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-sm">Recommendations {recs.data && !recs.data.enabled ? "(switched off)" : ""}</CardTitle>
          <Button size="sm" variant="outline" onClick={run} disabled={recs.data?.enabled === false}>Re-run analysis</Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {recs.loading && <p role="status" className="text-sm text-muted-foreground">Loading recommendations…</p>}
          {recs.data?.recommendations.length === 0 && <p className="text-sm text-muted-foreground">Nothing to review. Recommendations appear once there is dispensing history to learn from.</p>}
          {recs.data?.recommendations.map((r) => (
            <div key={r.id} className="rounded-lg border border-border p-3 text-sm">
              <p className="font-medium">{r.kind.replace(/_/g, " ")} · {r.summary}</p>
              <p className="text-xs text-muted-foreground">Confidence: {r.payload.confidence ?? "n/a"}{r.payload.forecast ? ` · 14-day demand ${r.payload.forecast.expectedUnits14d} (range ${r.payload.forecast.low}–${r.payload.forecast.high})` : ""}</p>
              <p className="mt-1 text-xs">{r.payload.explanation}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => decide(r.id, "APPROVED")}>Approve</Button>
                <Button size="sm" variant="outline" onClick={() => decide(r.id, "OVERRIDDEN")}>Override</Button>
                <Button size="sm" variant="ghost" onClick={() => decide(r.id, "REJECTED")}>Reject</Button>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{recs.data?.notice}</p>
        </CardContent>
      </Card>
    </div>
  );
}
