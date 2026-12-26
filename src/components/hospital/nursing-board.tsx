"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useApi } from "./use-api";

interface Ward { id: string; name: string }
interface Board { ward: Ward; policy: { maxPatientsPerNurse: number; minNursesPerShift: number } | null; census: number; unassigned: string[]; nurses: { staffId: string; name: string; load: number }[]; alerts: { code: string; severity: string; message: string }[]; beds: { id: string; label: string; admissionId: string | null; patient: { firstName: string; lastName: string; caseNumber: string } | null; acuity: number | null }[]; advisory: string }

/** Live nursing assignment board for one ward: patients by bed, who looks after them, and staffing prompts against the hospital's own policy. */
export function NursingBoard() {
  const wards = useApi<{ wards: Ward[] }>("/api/facility/his/wards");
  const [wardId, setWardId] = useState("");
  const board = useApi<Board>(wardId ? `/api/facility/his/nursing/board?wardId=${wardId}` : null);
  return (
    <div className="space-y-4" data-testid="nursing-board">
      <label className="block text-sm">Ward
        <select value={wardId} onChange={(e) => setWardId(e.target.value)} className="ml-2 rounded-md border border-input bg-background px-2 py-1 text-sm">
          <option value="">Select a ward…</option>
          {wards.data?.wards.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>
      {(wards.error || board.error) && <p role="alert" className="text-sm text-destructive">{wards.error ?? board.error}</p>}
      {wards.loading && <p role="status" className="text-sm text-muted-foreground">Loading wards…</p>}
      {wards.data?.wards.length === 0 && <p className="text-sm text-muted-foreground">No wards available.</p>}
      {!wardId && !wards.loading && <p className="text-sm text-muted-foreground">Select a ward to view its assignment board.</p>}
      {board.loading && <p role="status" className="text-sm text-muted-foreground">Loading assignment board…</p>}
      {board.data && (
        <>
          <p className="text-sm">{board.data.census} patient(s) · {board.data.nurses.length} nurse(s) on shift · {board.data.unassigned.length} unassigned{board.data.policy ? ` · approved max ${board.data.policy.maxPatientsPerNurse} per nurse` : " · no staffing policy approved"}</p>
          {board.data.alerts.length > 0 && (
            <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Staffing prompts</CardTitle></CardHeader><CardContent className="space-y-1">
              {board.data.alerts.map((a, i) => <p key={`${a.code}-${i}`} className={`text-sm ${a.severity === "URGENT" ? "font-semibold text-destructive" : ""}`}>{a.severity === "URGENT" ? "⚠ " : "• "}{a.message}</p>)}
              <p className="text-xs text-muted-foreground">{board.data.advisory}</p>
            </CardContent></Card>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Patients</CardTitle></CardHeader><CardContent className="space-y-1">
              {board.data.beds.length === 0 && <p className="text-sm text-muted-foreground">No occupied beds.</p>}
              {board.data.beds.map((b) => <p key={b.id} className="text-sm">{b.label}: {b.patient ? `${b.patient.lastName}, ${b.patient.firstName}` : "—"}{b.acuity != null ? ` · acuity ${b.acuity}` : ""}{b.admissionId && board.data!.unassigned.includes(b.admissionId) ? " · UNASSIGNED" : ""}</p>)}
            </CardContent></Card>
            <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Nurses on shift</CardTitle></CardHeader><CardContent className="space-y-1">
              {board.data.nurses.length === 0 && <p className="text-sm text-muted-foreground">No nurses rostered right now.</p>}
              {board.data.nurses.map((n) => <p key={n.staffId} className="text-sm">{n.name}: {n.load} patient(s)</p>)}
            </CardContent></Card>
          </div>
        </>
      )}
    </div>
  );
}
