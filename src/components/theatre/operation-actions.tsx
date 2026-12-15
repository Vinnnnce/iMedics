"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, inputClass, textareaClass } from "@/components/his/use-api";
import { OPERATION_STATUS_LABEL, STATUS_TRANSITIONS } from "@/lib/theatre/constants";
import type { OperationStatus } from "@prisma/client";

/** Status transitions, documentation and cancellation for a single operation. */
export function OperationActions({ operationId, status, canManage }: { operationId: string; status: OperationStatus; canManage: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockers, setBlockers] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [actualLoss, setActualLoss] = useState("");
  const [documentation, setDocumentation] = useState({ postopDiagnosis: "", postopNotes: "", complications: "", theatreNotes: "" });

  if (!canManage) return <p className="text-xs text-muted-foreground">You have read-only access to this operation.</p>;

  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null); setBlockers([]);
    try {
      await api(`/api/facility/operations/${operationId}`, { method: "PATCH", body });
      setReason(""); setNote("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const transitions = STATUS_TRANSITIONS[status] ?? [];

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-sm font-semibold">Operation control</h2>
      <div className="flex flex-wrap gap-2">
        {transitions.map((next) => (
          <Button
            key={next}
            size="sm"
            variant={["CANCELLED", "POSTPONED"].includes(next) ? "destructive" : next === "IN_THEATRE" ? "default" : "outline"}
            disabled={busy}
            onClick={() => send({ status: next, reason: reason || undefined, note: note || undefined })}
          >
            {OPERATION_STATUS_LABEL[next]}
          </Button>
        ))}
        {transitions.length === 0 && <span className="text-xs text-muted-foreground">No further transitions available.</span>}
      </div>
      <label className="block text-xs">Reason (required to cancel or postpone)
        <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="block text-xs">Progress note
        <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      <div className="grid gap-2 border-t pt-3 md:grid-cols-2">
        <label className="text-xs">Actual blood loss (ml)
          <input type="number" min={0} className={inputClass} value={actualLoss} onChange={(e) => setActualLoss(e.target.value)} />
        </label>
        <div className="flex items-end">
          <Button size="sm" variant="outline" disabled={busy || actualLoss === ""} onClick={() => send({ actualBloodLossMl: Number(actualLoss) })}>Record blood loss</Button>
        </div>
        <label className="text-xs">Postoperative diagnosis
          <input className={inputClass} value={documentation.postopDiagnosis} onChange={(e) => setDocumentation((d) => ({ ...d, postopDiagnosis: e.target.value }))} />
        </label>
        <label className="text-xs">Complications
          <input className={inputClass} value={documentation.complications} onChange={(e) => setDocumentation((d) => ({ ...d, complications: e.target.value }))} />
        </label>
        <label className="text-xs md:col-span-2">Operative note
          <textarea rows={3} className={textareaClass} value={documentation.postopNotes} onChange={(e) => setDocumentation((d) => ({ ...d, postopNotes: e.target.value }))} />
        </label>
        <div>
          <Button size="sm" variant="outline" disabled={busy || !documentation.postopNotes && !documentation.postopDiagnosis} onClick={() => send(documentation)}>Save operative record</Button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">{error}</p>}
      {blockers.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
          {blockers.map((b) => <li key={b}>· {b}</li>)}
        </ul>
      )}
    </div>
  );
}
