"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

interface AlertRow {
  id: string; status: string; summary: string | null; escalationLevel: number; createdAt: string; acknowledgedAt: string | null;
  events: { id: string; kind: string; note: string | null; createdAt: string }[];
  result: { item: { id: string; nameSnapshot: string; order: { orderNumber: string; requestedBy: { name: string }; patient: { firstName: string; lastName: string; caseNumber: string } } } };
}

export function CriticalAlerts() {
  const [alerts, setAlerts] = useState<AlertRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    apiClient.get<{ alerts: AlertRow[] }>("/facility/investigations/alerts")
      .then((r) => { if (active) setAlerts(r.alerts); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  if (failed) return <div className="space-y-3"><p role="alert" className="text-sm text-destructive">Could not load critical-result alerts.</p><Button variant="outline" size="sm" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>Try again</Button></div>;
  if (!alerts) return <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading alerts...</div>;
  if (alerts.length === 0) return <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No critical-result alerts.</p>;
  return (
    <div className="space-y-3">
      {alerts.map((a) => {
        const open = a.status === "SENT" || a.status === "ESCALATED";
        const item = a.result.item;
        return (
          <Card key={a.id} className={open ? "border-destructive/40" : ""}>
            <CardContent className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 font-medium">{open && <TriangleAlert className="size-4 text-destructive" aria-hidden />}<Link className="hover:underline" href={`/lab/results-reports/items/${item.id}`}>{item.nameSnapshot}</Link> - {item.order.patient.firstName} {item.order.patient.lastName}</p>
                  <p className="text-xs text-muted-foreground">{item.order.orderNumber} · Ordering doctor: {item.order.requestedBy.name} · {a.summary}</p>
                </div>
                <Badge variant={open ? "destructive" : "success"}>{a.status === "ACKNOWLEDGED" ? "Acknowledged" : a.status === "ESCALATED" ? `Escalated (level ${a.escalationLevel})` : a.status === "SENT" ? "Awaiting acknowledgement" : a.status.toLowerCase()}</Badge>
              </div>
              <ol className="space-y-0.5 text-xs text-muted-foreground">{a.events.map((e) => <li key={e.id}>{new Date(e.createdAt).toLocaleString()} - {e.kind.toLowerCase()}{e.note ? ` (${e.note})` : ""}</li>)}</ol>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
