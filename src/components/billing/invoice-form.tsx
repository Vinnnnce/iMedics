"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

interface Found { id: string; caseNumber: string; firstName: string; lastName: string }
interface Line { description: string; quantity: string; unitPrice: string; discount: string }
const blank = (): Line => ({ description: "", quantity: "1", unitPrice: "", discount: "" });

/** Draft an invoice for a patient already linked to this facility. Totals are shown here; the server recomputes them. */
export function InvoiceForm() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const searchVersion = useRef(0);
  const [patient, setPatient] = useState<Found | null>(null);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [busy, setBusy] = useState(false);

  const search = async (value: string) => {
    const version = ++searchVersion.current;
    setQuery(value);
    setResults([]);
    if (value.trim().length < 2) { setSearchState("idle"); return; }
    setSearchState("loading");
    try {
      const data = await apiClient.get<{ patients: Found[] }>(`/facility/his/billing/patients?q=${encodeURIComponent(value.trim())}`);
      if (version === searchVersion.current) { setResults(data.patients); setSearchState("ready"); }
    } catch {
      if (version === searchVersion.current) setSearchState("error");
    }
  };

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const num = (v: string) => (Number.isFinite(Number(v)) && v.trim() !== "" ? Number(v) : 0);
  const total = lines.reduce((sum, l) => sum + Math.max(0, num(l.quantity) * num(l.unitPrice) - num(l.discount)), 0);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!patient) return;
    setBusy(true);
    try {
      const body = {
        patientId: patient.id,
        lines: lines.map((l) => ({ description: l.description, quantity: Math.trunc(num(l.quantity)), unitPrice: l.unitPrice, ...(l.discount.trim() ? { discount: l.discount } : {}) })),
      };
      const { invoice } = await apiClient.post<{ invoice: { id: string } }>("/facility/his/billing/invoices", body);
      toast.success("Draft saved. Review it, then issue it.");
      router.push(`/lab/billing/${invoice.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the invoice");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6" aria-label="New invoice">
      <Card className="beeline-card"><CardContent className="space-y-3 p-4">
        <label htmlFor="inv-patient" className="text-sm font-medium">Patient</label>
        {patient ? (
          <div className="flex items-center justify-between rounded-lg border p-3 text-sm">
            <span>{patient.firstName} {patient.lastName} <span className="text-muted-foreground">({patient.caseNumber})</span></span>
            <Button type="button" variant="ghost" size="sm" onClick={() => { searchVersion.current++; setPatient(null); setQuery(""); setResults([]); setSearchState("idle"); }}>Change</Button>
          </div>
        ) : (
          <>
            <Input id="inv-patient" value={query} onChange={(e) => search(e.target.value)} placeholder="Search by name or case number" autoComplete="off" />
            {searchState === "loading" && <p role="status" className="text-sm text-muted-foreground">Searching patients…</p>}
            {searchState === "error" && <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-sm text-destructive">Could not search patients.</p><Button type="button" variant="outline" size="sm" onClick={() => void search(query)}>Try again</Button></div>}
            {searchState === "ready" && results.length === 0 && <p className="text-sm text-muted-foreground">No matching patients found.</p>}
            {results.length > 0 && (
              <ul className="divide-y rounded-lg border" role="listbox" aria-label="Matching patients">
                {results.map((p) => (
                  <li key={p.id}>
                    <button type="button" role="option" aria-selected="false" className="w-full p-3 text-left text-sm hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" onClick={() => { searchVersion.current++; setPatient(p); setResults([]); setSearchState("idle"); }}>
                      {p.firstName} {p.lastName} <span className="text-muted-foreground">({p.caseNumber})</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">Only patients already seen at this facility can be billed.</p>
          </>
        )}
      </CardContent></Card>

      <Card className="beeline-card"><CardContent className="space-y-4 p-4">
        <p className="text-sm font-medium">Charges</p>
        {lines.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_5rem_8rem_8rem_auto]">
            <Input aria-label={`Description, line ${i + 1}`} placeholder="Service or item" required maxLength={200} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
            <Input aria-label={`Quantity, line ${i + 1}`} inputMode="numeric" required value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
            <Input aria-label={`Unit price in naira, line ${i + 1}`} inputMode="decimal" placeholder="Price (₦)" required value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} />
            <Input aria-label={`Discount in naira, line ${i + 1}`} inputMode="decimal" placeholder="Discount (₦)" value={l.discount} onChange={(e) => setLine(i, { discount: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" size="sm" className="rounded-lg" disabled={lines.length >= 100} onClick={() => setLines((ls) => [...ls, blank()])}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Add line
          </Button>
          <p className="text-sm font-semibold" aria-live="polite">Total ₦{total.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
        </div>
      </CardContent></Card>

      <Button type="submit" className="rounded-xl" disabled={busy || !patient}>
        {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} Save draft
      </Button>
    </form>
  );
}
