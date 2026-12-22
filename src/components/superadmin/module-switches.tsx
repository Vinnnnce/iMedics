"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, apiClient } from "@/lib/api-client";
import { globalSwitchKey, policyRulesSchema } from "@/lib/platform/policy";

export type ModuleSwitch = {
  resource: string;
  mode: string;
  revision: number;
  otherPolicies: number;
};

function human(value: string) {
  return value.toLowerCase().replaceAll("_", " ");
}

export function ModuleSwitches({ initialSwitches, canManage }: { initialSwitches: ModuleSwitch[]; canManage: boolean }) {
  const router = useRouter();
  const [switches, setSwitches] = useState(initialSwitches);
  const [selected, setSelected] = useState<ModuleSwitch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) setSwitches(initialSwitches); });
    return () => { active = false; };
  }, [initialSwitches]);

  return <>
    {!canManage && <p className="text-sm text-muted-foreground">Viewing is available to your administrator role. Changing global switches requires a Super Administrator grant and fresh MFA.</p>}
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {switches.map((item) => {
        const valid = item.mode === "ENABLED" || item.mode === "DISABLED";
        const enabled = item.mode === "ENABLED";
        return <article key={item.resource} className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
          <div className="flex items-start justify-between gap-2">
            <h2 className="break-words text-sm font-semibold capitalize">{human(item.resource)}</h2>
            <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs">{valid ? (enabled ? "Global switch on" : "Global switch off") : "Review required"}</span>
          </div>
          <p className="text-xs text-muted-foreground">{item.otherPolicies ? `${item.otherPolicies} other polic${item.otherPolicies === 1 ? "y" : "ies"} may also apply.` : "Other service or facility permissions may still apply."}</p>
          <Button type="button" variant="outline" className="mt-auto" disabled={!canManage || !valid} aria-label={`${enabled ? "Turn off" : "Turn on"} ${human(item.resource)}`} onClick={() => { setError(""); setNotice(""); setSelected(item); }}>
            {enabled ? "Turn off" : "Turn on"}
          </Button>
        </article>;
      })}
    </div>
    <Dialog open={selected !== null} onOpenChange={(open) => { if (!open && !busy) setSelected(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{selected?.mode === "ENABLED" ? "Turn off" : "Turn on"} {selected && human(selected.resource)}</DialogTitle>
          <DialogDescription>Off blocks new changes on covered workflows but keeps existing records readable, downloadable and printable. Shared workflows can be affected by more than one switch. It may interrupt care; coordinate with affected clinical teams before continuing. Turning on removes only this global switch; other policies and permissions remain in effect.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <form className="grid gap-4" onSubmit={async (event) => {
          event.preventDefault();
          if (!selected) return;
          const form = new FormData(event.currentTarget);
          const mode = selected.mode === "ENABLED" ? "DISABLED" : "ENABLED";
          setBusy(true);
          setError("");
          try {
            const response = await apiClient.post<{ result: { revision: number; mode: string } }>("/admin/control", {
              action: "POLICY", key: globalSwitchKey(selected.resource), expectedRevision: selected.revision,
              kind: "FEATURE", resource: selected.resource, mode, rules: policyRulesSchema.parse({}),
              reason: form.get("reason"), confirmation: form.get("confirmation"),
            });
            setSwitches((items) => items.map((item) => item.resource === selected.resource ? { ...item, revision: response.result.revision, mode: response.result.mode } : item));
            setNotice(`${human(selected.resource)} global switch ${mode === "ENABLED" ? "turned on" : "turned off"}. Other policies may still apply.`);
            setSelected(null);
            router.refresh();
          } catch (cause) {
            if (cause instanceof ApiError && cause.status === 409) {
              setSelected(null);
              setNotice("The policy changed. Review the refreshed switch before trying again.");
              router.refresh();
            } else {
              setError(cause instanceof Error ? cause.message : "The global switch could not be changed");
            }
          } finally {
            setBusy(false);
          }
        }}>
          <label className="grid gap-2 text-sm">Reason for change
            <textarea name="reason" required minLength={15} maxLength={2000} className="min-h-20 rounded-lg border border-input bg-background p-2" />
          </label>
          <label className="grid gap-2 text-sm">Type APPLY POLICY to confirm
            <input name="confirmation" required pattern="APPLY POLICY" autoComplete="off" className="min-h-11 rounded-lg border border-input bg-background px-3" />
          </label>
          <Button type="submit" disabled={busy}>{busy ? "Applying…" : "Apply global switch"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
