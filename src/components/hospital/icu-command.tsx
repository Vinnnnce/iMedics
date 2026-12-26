"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sendJson, useApi } from "./use-api";

interface Unit { id: string; name: string; parentId: string | null; patients: number; capacity: number | null; beds: { total: number; occupied: number; available: number }; nursesOnDuty: number }
interface Command { units: Unit[]; openAlerts: Record<string, number>; equipment: Record<string, number>; note: string }
interface Alert { id: string; severity: string; title: string; status: string; inputs: { rule?: string; readings?: { at: string; value: number }[]; note?: string }; icuAdmission: { unit: { name: string }; admission: { patient: { firstName: string; lastName: string; caseNumber: string } } }; rule: { escalateAfterMinutes: number | null } | null }

const tone = (s: string) => (s === "CRITICAL" ? "border-red-500/60 bg-red-500/10" : s === "WARNING" ? "border-amber-500/60 bg-amber-500/10" : "border-border");

/** Central ICU command view: every unit's census, the live alert queue (critical first) and equipment, refreshed on demand. */
export function IcuCommand() {
  const command = useApi<Command>("/api/facility/his/icu/command");
  const alerts = useApi<{ alerts: Alert[] }>("/api/facility/his/icu/alerts");
  const [message, setMessage] = useState<string | null>(null);

  async function act(id: string, status: string) {
    const resolution = status === "RESOLVED" || status === "FALSE_POSITIVE" ? window.prompt("How was this resolved?") : undefined;
    if ((status === "RESOLVED" || status === "FALSE_POSITIVE") && !resolution) return;
    const r = await sendJson(`/api/facility/his/icu/alerts/${id}`, "PATCH", { status, ...(resolution ? { resolution } : {}), ...(status === "SNOOZED" ? { snoozeMinutes: 15 } : {}) });
    setMessage(r.ok ? null : String(r.data.error));
    alerts.reload(); command.reload();
  }

  return (
    <div className="space-y-4" data-testid="icu-command">
      {(command.error || alerts.error || message) && <p role="alert" className="text-sm text-destructive">{command.error ?? alerts.error ?? message}</p>}
      {(command.loading || alerts.loading) && <p role="status" className="text-sm text-muted-foreground">Loading ICU information…</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {command.data?.units.map((u) => (
          <Card key={u.id}>
            <CardHeader className="pb-2"><CardTitle className="text-sm">{u.parentId ? "↳ " : ""}{u.name}</CardTitle></CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p><b>{u.patients}</b> patient(s){u.capacity != null ? ` of ${u.capacity}` : ""}</p>
              <p className="text-xs text-muted-foreground">Beds {u.beds.occupied}/{u.beds.total} occupied · {u.beds.available} free · {u.nursesOnDuty} nurse(s) on duty</p>
            </CardContent>
          </Card>
        ))}
        {command.data?.units.length === 0 && <p className="text-sm text-muted-foreground">No ICU units yet. Create the central ICU first.</p>}
      </div>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-sm">Alerts{command.data && ` — ${command.data.openAlerts.CRITICAL ?? 0} critical, ${command.data.openAlerts.WARNING ?? 0} warning`}</CardTitle>
          <Button size="sm" variant="outline" onClick={() => { alerts.reload(); command.reload(); }}>Refresh</Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {alerts.data?.alerts.length === 0 && <p className="text-sm text-muted-foreground">No open alerts. Alerts only come from rules your clinical governance has approved.</p>}
          {alerts.data?.alerts.map((a) => (
            <div key={a.id} className={`rounded-lg border p-3 text-sm ${tone(a.severity)}`} data-testid={`alert-${a.id}`}>
              <p className="font-medium">{a.severity} · {a.title} <span className="text-xs font-normal text-muted-foreground">({a.status.toLowerCase()})</span></p>
              <p className="text-xs">{a.icuAdmission.admission.patient.lastName}, {a.icuAdmission.admission.patient.firstName} · {a.icuAdmission.admission.patient.caseNumber} · {a.icuAdmission.unit.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">{a.inputs.rule}{a.inputs.readings?.length ? ` — readings: ${a.inputs.readings.map((r) => r.value).join(", ")}` : ""}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {a.status === "OPEN" || a.status === "ESCALATED" ? <Button size="sm" onClick={() => act(a.id, "ACKNOWLEDGED")}>Acknowledge</Button> : null}
                {a.severity !== "CRITICAL" && a.status !== "SNOOZED" ? <Button size="sm" variant="outline" onClick={() => act(a.id, "SNOOZED")}>Snooze 15 min</Button> : null}
                <Button size="sm" variant="outline" onClick={() => act(a.id, "ESCALATED")}>Escalate</Button>
                <Button size="sm" variant="outline" onClick={() => act(a.id, "RESOLVED")}>Resolve</Button>
                <Button size="sm" variant="ghost" onClick={() => act(a.id, "FALSE_POSITIVE")}>False positive</Button>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{command.data?.note}</p>
        </CardContent>
      </Card>
    </div>
  );
}
