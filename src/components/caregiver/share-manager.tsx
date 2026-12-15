"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

export interface GrantView {
  id: string;
  granteeEmail: string;
  relationship: string;
  scopeLabels: string[];
  status: string;
  statusLabel: string;
  expiresOn: string;
  canRevoke: boolean;
}

const DURATIONS = [
  { days: 7, label: "1 week" },
  { days: 30, label: "1 month" },
  { days: 90, label: "3 months" },
  { days: 365, label: "1 year" },
];

/** Invite a relative or carer, choose exactly what they may see and for how long, and end access at any time. */
export function ShareManager({ grants, options }: { grants: GrantView[]; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [relationship, setRelationship] = useState("");
  const [days, setDays] = useState(30);
  const [scopes, setScopes] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = (value: string) => setScopes((s) => (s.includes(value) ? s.filter((x) => x !== value) : [...s, value]));

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("invite");
    try {
      await apiClient.post("/patient/caregivers", { email, relationship, scopes, days });
      toast.success("Invitation sent. They will see it when they sign in with that email address.");
      setEmail(""); setRelationship(""); setScopes([]);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the invitation");
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (id: string) => {
    setBusy(id);
    try {
      await apiClient.post(`/patient/caregivers/${id}/revoke`, {});
      toast.success("Access ended.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not end access");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="beeline-card">
        <CardContent className="p-4">
          <form onSubmit={invite} className="space-y-4" aria-label="Share your record with someone">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="cg-email" className="text-sm font-medium">Their email address</label>
                <Input id="cg-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="off" />
              </div>
              <div className="space-y-1">
                <label htmlFor="cg-rel" className="text-sm font-medium">Who are they to you?</label>
                <Input id="cg-rel" required minLength={2} maxLength={40} value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="Daughter, carer, friend" />
              </div>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">What may they see? Nothing is shared unless you tick it.</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {options.map((o) => (
                  <label key={o.value} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={scopes.includes(o.value)} onChange={() => toggle(o.value)} />
                    {o.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="space-y-1">
              <label htmlFor="cg-days" className="text-sm font-medium">For how long?</label>
              <select id="cg-days" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm sm:w-48">
                {DURATIONS.map((d) => <option key={d.days} value={d.days}>{d.label}</option>)}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">
              They only ever see records already released to you, never drafts. They must accept from an account using that email address.
              You can end access at any time.
            </p>
            <Button type="submit" disabled={busy === "invite" || scopes.length === 0} className="rounded-xl">
              {busy === "invite" && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} Send invitation
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">People you share with</h2>
        {grants.length === 0 && <p className="text-sm text-muted-foreground">You have not shared your record with anyone.</p>}
        {grants.map((g) => (
          <Card key={g.id} className="beeline-card">
            <CardContent className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">{g.granteeEmail} <span className="font-normal text-muted-foreground">({g.relationship})</span></p>
                <Badge variant={g.status === "ACTIVE" ? "secondary" : "outline"} className="rounded-lg">{g.statusLabel}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">Can see: {g.scopeLabels.join(", ")}</p>
              <p className="text-xs text-muted-foreground">Until {g.expiresOn}</p>
              {g.canRevoke && (
                <Button type="button" variant="outline" size="sm" className="rounded-lg" disabled={busy === g.id} onClick={() => revoke(g.id)}>
                  {busy === g.id && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} End access now
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
