"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

export interface ItemView { id: string; drugName: string; prescribed: number; dispensed: number; substitutedWith: string | null }
interface Props {
  id: string;
  status: string;
  alertCount: number;
  items: ItemView[];
  approvers: { userId: string; name: string }[];
  counselled: boolean;
}
const selectClass = "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm";

/** The pharmacist's controls, shown only for the steps the request is ready for. */
export function FulfilmentActions({ id, status, alertCount, items, approvers, counselled }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [ack, setAck] = useState(false);
  const [ackNote, setAckNote] = useState("");
  const [reason, setReason] = useState("");
  const [counsel, setCounsel] = useState("");
  const [patientAck, setPatientAck] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [partial, setPartial] = useState<Record<string, boolean>>({});
  const [sub, setSub] = useState<Record<string, { name: string; why: string }>>({});
  const [second, setSecond] = useState("");

  const run = async (name: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(name);
    try { await fn(); toast.success(done); router.refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "That did not work"); }
    finally { setBusy(null); }
  };
  const base = `/facility/his/pharmacy/fulfilments/${id}`;
  const spin = (n: string) => busy === n && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />;
  const dispensing = status === "VERIFIED" || status === "PARTIALLY_DISPENSED";
  const handover = status === "PARTIALLY_DISPENSED" || status === "DISPENSED";

  return (
    <div className="space-y-4 print:hidden">
      {status === "REQUESTED" && (
        <Card className="beeline-card"><CardContent className="p-4">
          <form className="space-y-3" aria-label="Check this prescription" onSubmit={(e) => {
            e.preventDefault();
            run("verify", () => apiClient.post(`${base}/verify`, { notes: notes || undefined, acknowledgeAlerts: alertCount > 0 ? ack : undefined, acknowledgementNote: alertCount > 0 ? ackNote : undefined }), "Prescription checked.");
          }}>
            <p className="text-sm font-medium">Pharmacist check</p>
            {alertCount > 0 && (
              <div className="space-y-2 rounded-lg border border-destructive/40 p-3">
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1 h-4 w-4" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  I have reviewed the {alertCount} safety alert{alertCount === 1 ? "" : "s"} above
                </label>
                <Input aria-label="Why it is safe to proceed" placeholder="Why it is safe to proceed (required)" value={ackNote} minLength={5} onChange={(e) => setAckNote(e.target.value)} />
              </div>
            )}
            <Input aria-label="Notes" placeholder="Notes (optional)" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            <Button type="submit" className="rounded-xl" disabled={busy !== null || (alertCount > 0 && (!ack || ackNote.trim().length < 5))}>{spin("verify")} Confirm check</Button>
          </form>
        </CardContent></Card>
      )}

      {dispensing && items.filter((i) => i.prescribed > i.dispensed).map((item) => {
        const left = item.prescribed - item.dispensed;
        const s = sub[item.id];
        return (
          <Card key={item.id} className="beeline-card"><CardContent className="p-4">
            <form className="space-y-3" aria-label={`Dispense ${item.drugName}`} onSubmit={(e) => {
              e.preventDefault();
              run(`d-${item.id}`, () => apiClient.post(`${base}/dispense`, {
                itemId: item.id, quantity: Number(qty[item.id] ?? left), allowPartial: !!partial[item.id],
                ...(second ? { secondApproverId: second } : {}),
                ...(s?.name ? { substitution: { substituteName: s.name, reason: s.why } } : {}),
              }), "Dispensed.");
            }}>
              <p className="text-sm font-medium">{item.drugName} <span className="font-normal text-muted-foreground">· {left} left to dispense</span></p>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="space-y-1"><label htmlFor={`q-${item.id}`} className="text-xs text-muted-foreground">Quantity</label>
                  <Input id={`q-${item.id}`} inputMode="numeric" required value={qty[item.id] ?? String(left)} onChange={(e) => setQty({ ...qty, [item.id]: e.target.value })} /></div>
                <div className="space-y-1"><label htmlFor={`s-${item.id}`} className="text-xs text-muted-foreground">Substitute (optional)</label>
                  <Input id={`s-${item.id}`} maxLength={160} value={s?.name ?? ""} onChange={(e) => setSub({ ...sub, [item.id]: { name: e.target.value, why: s?.why ?? "" } })} /></div>
                <div className="space-y-1"><label htmlFor={`w-${item.id}`} className="text-xs text-muted-foreground">Reason for substitute</label>
                  <Input id={`w-${item.id}`} maxLength={300} value={s?.why ?? ""} onChange={(e) => setSub({ ...sub, [item.id]: { name: s?.name ?? "", why: e.target.value } })} /></div>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={!!partial[item.id]} onChange={(e) => setPartial({ ...partial, [item.id]: e.target.checked })} /> Allow a partial fill if stock is short</label>
              <Button type="submit" className="rounded-xl" disabled={busy !== null}>{spin(`d-${item.id}`)} Dispense</Button>
            </form>
          </CardContent></Card>
        );
      })}

      {dispensing && (
        <div className="space-y-1">
          <label htmlFor="second" className="text-xs text-muted-foreground">Second pharmacist (required for controlled medicines)</label>
          <select id="second" className={selectClass} value={second} onChange={(e) => setSecond(e.target.value)}>
            <option value="">None</option>
            {approvers.map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}
          </select>
        </div>
      )}

      {handover && (
        <Card className="beeline-card"><CardContent className="p-4">
          <form className="space-y-3" aria-label="Record counselling" onSubmit={(e) => {
            e.preventDefault();
            run("counsel", () => apiClient.post(`${base}/counsel`, { notes: counsel, patientAcknowledged: patientAck }), "Counselling recorded.");
          }}>
            <p className="text-sm font-medium">Counselling and handover{counselled ? " (recorded; update if needed)" : ""}</p>
            <Input aria-label="Counselling given" required minLength={5} maxLength={500} placeholder="What the patient was told" value={counsel} onChange={(e) => setCounsel(e.target.value)} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={patientAck} onChange={(e) => setPatientAck(e.target.checked)} /> The patient confirmed they understood</label>
            <Button type="submit" variant="outline" className="rounded-xl" disabled={busy !== null}>{spin("counsel")} Save</Button>
          </form>
        </CardContent></Card>
      )}

      {(status === "REQUESTED" || status === "VERIFIED") && (
        <Card className="beeline-card"><CardContent className="p-4">
          <form className="space-y-3" aria-label="Decline this request" onSubmit={(e) => { e.preventDefault(); run("reject", () => apiClient.post(`${base}/reject`, { reason }), "Request declined."); }}>
            <p className="text-sm font-medium">Cannot fill this prescription</p>
            <Input aria-label="Reason" required minLength={5} maxLength={300} placeholder="Reason the patient will see" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button type="submit" variant="outline" className="rounded-xl" disabled={busy !== null}>{spin("reject")} Decline</Button>
          </form>
        </CardContent></Card>
      )}
    </div>
  );
}
