"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { facilityServicesEnabled } from "@/lib/availability";
import { apiClient } from "@/lib/api-client";

export interface SentView { id: string; pharmacy: string; status: string; statusLabel: string; note: string | null; canCancel: boolean }

/** Send an active prescription to a verified pharmacy, and follow it. Only that pharmacy sees this prescription. */
export function SendToPharmacy({ prescriptionId, pharmacies, sent }: { prescriptionId: string; pharmacies: { id: string; name: string }[]; sent: SentView[] }) {
  const router = useRouter();
  const [pharmacyId, setPharmacyId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (name: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(name);
    try { await fn(); toast.success(done); router.refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "That did not work"); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-3 border-t border-border/60 pt-3 print:hidden" aria-label="Pharmacy">
      <p className="text-sm font-medium">Pharmacy</p>
      {sent.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{s.pharmacy}{s.note ? <span className="block text-xs text-muted-foreground">{s.note}</span> : null}</span>
          <span className="flex items-center gap-2">
            <Badge variant={s.status === "DISPENSED" ? "secondary" : "outline"} className="rounded-lg">{s.statusLabel}</Badge>
            {s.canCancel && (
              <Button type="button" size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(s.id, () => apiClient.post(`/patient/fulfilments/${s.id}/cancel`), "Request withdrawn.")}>
                {busy === s.id && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} Withdraw
              </Button>
            )}
          </span>
        </div>
      ))}
      {pharmacies.length > 0 ? (
        <form className="flex flex-wrap items-end gap-2" aria-label="Send to a pharmacy" onSubmit={(e) => { e.preventDefault(); act("send", () => apiClient.post(`/patient/prescriptions/${prescriptionId}/fulfilment`, { pharmacyId }), "Sent to the pharmacy."); }}>
          <div className="space-y-1">
            <label htmlFor={`ph-${prescriptionId}`} className="text-xs text-muted-foreground">Send to</label>
            <select id={`ph-${prescriptionId}`} required value={pharmacyId} onChange={(e) => setPharmacyId(e.target.value)} className="h-9 w-64 max-w-full rounded-lg border border-input bg-background px-2 text-sm">
              <option value="">Choose a pharmacy</option>
              {pharmacies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <Button type="submit" size="sm" className="rounded-lg" disabled={busy !== null || !pharmacyId}>
            {busy === "send" && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} Send prescription
          </Button>
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">{facilityServicesEnabled() ? "No other verified pharmacy is available to send this to." : "Sending prescriptions to a pharmacy is coming soon."}</p>
      )}
      <p className="text-xs text-muted-foreground">Only the pharmacy you choose can see this prescription.</p>
    </div>
  );
}
