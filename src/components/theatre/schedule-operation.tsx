"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarPlus, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, inputClass, textareaClass } from "@/components/his/use-api";

interface Options {
  departmentScoped: boolean;
  theatres: { id: string; name: string; status: string; departmentId: string | null }[];
  departments: { id: string; name: string; parentId: string | null }[];
  staff: { id: string; fullName: string; facilityRole: string; specialty: string | null; professionalTitle: string | null; surgical: boolean }[];
  patients: {
    admissionId: string; patientId: string; caseNumber: string; name: string; gender: string;
    dateOfBirth: string; bloodGroup: string | null; ward: string | null; bed: string | null; diagnosis: string | null;
  }[];
}

type Conflict = { type: string; message: string; operationNumber?: string };

const todayInput = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const ROLES: { key: string; label: string }[] = [
  { key: "LEAD_SURGEON", label: "Lead surgeon" },
  { key: "ASSISTANT_SURGEON", label: "Assistant surgeon" },
  { key: "ANAESTHESIOLOGIST", label: "Anaesthesiologist" },
  { key: "ANAESTHESIA_ASSISTANT", label: "Anaesthesia assistant" },
  { key: "SCRUB_NURSE", label: "Scrub nurse" },
  { key: "CIRCULATING_NURSE", label: "Circulating nurse" },
];

/** Operation scheduling form. Checks room, team and blood-plan conflicts before saving. */
export function ScheduleOperation() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Options | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockers, setBlockers] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [patientId, setPatientId] = useState("");
  const [theatreId, setTheatreId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [subdepartmentId, setSubdepartmentId] = useState("");
  const [team, setTeam] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    name: "", urgency: "ELECTIVE", classification: "MAJOR", anaesthesiaType: "General",
    diagnosis: "", plannedProcedure: "", scheduledStart: todayInput(), expectedMinutes: 90,
    consentStatus: "PENDING", preopAssessmentStatus: "PENDING", bloodGroup: "", rhesusFactor: "",
    estimatedBloodLossMl: "", transfusionRequired: false, bloodUnitsRequested: 0,
    bloodUnitsCrossmatched: 0, bloodBankConfirmed: false, specialRequirements: "", theatreNotes: "",
    postopDestination: "Recovery room",
  });
  const [overrideReason, setOverrideReason] = useState("");

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    if (!open || options) return;
    api<Options>("/api/facility/operations/options")
      .then(setOptions)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load options"));
  }, [open, options]);

  const selectedPatient = options?.patients.find((p) => p.patientId === patientId);
  const departmentIds = new Set(options?.departments.map((d) => d.id) ?? []);
  const parentDepartments = options?.departments.filter((d) => !d.parentId || !departmentIds.has(d.parentId)) ?? [];
  const subdepartments = options?.departments.filter((d) => d.parentId === departmentId) ?? [];

  const payload = () => {
    const teamList = Object.entries(team).filter(([, staffId]) => staffId).map(([role, staffId]) => ({ role, staffId }));
    return {
      patientId,
      admissionId: selectedPatient?.admissionId,
      theatreId: theatreId || null,
      departmentId: departmentId || null,
      subdepartmentId: subdepartmentId || null,
      name: form.name,
      urgency: form.urgency,
      classification: form.classification,
      anaesthesiaType: form.anaesthesiaType || undefined,
      diagnosis: form.diagnosis || undefined,
      plannedProcedure: form.plannedProcedure || undefined,
      specialRequirements: form.specialRequirements || undefined,
      theatreNotes: form.theatreNotes || undefined,
      scheduledStart: new Date(form.scheduledStart).toISOString(),
      expectedMinutes: Number(form.expectedMinutes),
      consentStatus: form.consentStatus,
      preopAssessmentStatus: form.preopAssessmentStatus,
      bloodGroup: form.bloodGroup || undefined,
      rhesusFactor: form.rhesusFactor || undefined,
      bloodGroupSource: form.bloodGroup ? "Entered on operation record" : undefined,
      estimatedBloodLossMl: form.estimatedBloodLossMl === "" ? null : Number(form.estimatedBloodLossMl),
      transfusionRequired: form.transfusionRequired,
      bloodUnitsRequested: Number(form.bloodUnitsRequested),
      bloodUnitsCrossmatched: Number(form.bloodUnitsCrossmatched),
      bloodBankConfirmed: form.bloodBankConfirmed,
      postopDestination: form.postopDestination || undefined,
      team: teamList,
      overrideReason: overrideReason || undefined,
    };
  };

  const check = async () => {
    setError(null); setBlockers([]); setConflicts([]);
    try {
      const res = await api<{ conflicts: Conflict[]; requiresOverride: boolean }>("/api/facility/operations/conflicts", {
        body: {
          theatreId: theatreId || null,
          departmentId: departmentId || null,
          scheduledStart: new Date(form.scheduledStart).toISOString(),
          expectedMinutes: Number(form.expectedMinutes),
          staffIds: Object.values(team).filter(Boolean),
          equipment: [],
        },
      });
      setConflicts(res.conflicts);
      if (!res.conflicts.length) setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Conflict check failed");
    }
  };

  const submit = async () => {
    setBusy(true); setError(null); setBlockers([]); setConflicts([]);
    try {
      await api("/api/facility/operations", { body: payload() });
      setOpen(false);
      setOptions(null);
      setTeam({}); setPatientId(""); setOverrideReason("");
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to schedule";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button size="sm" onClick={() => setOpen(true)} data-testid="button-schedule-operation">
        <CalendarPlus /> Schedule operation
      </Button>
    );
  }

  return (
    <div className="w-full space-y-4 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Schedule an operation</h2>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-xs md:col-span-2">Admitted patient
          <select className={inputClass} value={patientId} onChange={(e) => setPatientId(e.target.value)} aria-label="Patient">
            <option value="">Select an admitted patient…</option>
            {options?.patients.map((p) => (
              <option key={p.patientId} value={p.patientId}>{p.name} · {p.caseNumber} · {p.ward ?? "no ward"}{p.bed ? ` / ${p.bed}` : ""}</option>
            ))}
          </select>
        </label>
        <div className="rounded-lg border bg-muted/40 p-2 text-xs">
          {selectedPatient ? (
            <>
              <p className="font-medium">{selectedPatient.name}</p>
              <p className="text-muted-foreground">{selectedPatient.caseNumber} · {selectedPatient.ward ?? "—"} {selectedPatient.bed ? `/ ${selectedPatient.bed}` : ""}</p>
              <p className="mt-1">Blood group on file: {selectedPatient.bloodGroup ?? "not recorded"}</p>
              {selectedPatient.diagnosis && <p className="mt-1 text-muted-foreground">{selectedPatient.diagnosis}</p>}
            </>
          ) : <span className="text-muted-foreground">Patient details appear here.</span>}
        </div>
        <label className="text-xs">Operation name<input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
        <label className="text-xs">Urgency<select className={inputClass} value={form.urgency} onChange={(e) => set("urgency", e.target.value)}><option>ELECTIVE</option><option>EMERGENCY</option></select></label>
        <label className="text-xs">Classification<select className={inputClass} value={form.classification} onChange={(e) => set("classification", e.target.value)}><option>MINOR</option><option>INTERMEDIATE</option><option>MAJOR</option><option>MAJOR_PLUS</option></select></label>
        <label className="text-xs">Department<select className={inputClass} value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setSubdepartmentId(""); }}>{!options?.departmentScoped && <option value="">Unassigned</option>}{parentDepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-xs">Subdepartment<select className={inputClass} value={subdepartmentId} onChange={(e) => setSubdepartmentId(e.target.value)} disabled={!subdepartments.length}><option value="">None</option>{subdepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-xs">Theatre<select className={inputClass} value={theatreId} onChange={(e) => setTheatreId(e.target.value)}><option value="">Assign later</option>{options?.theatres.map((t) => <option key={t.id} value={t.id} disabled={t.status === "MAINTENANCE"}>{t.name}{t.status !== "AVAILABLE" ? ` (${t.status.toLowerCase()})` : ""}</option>)}</select></label>
        <label className="text-xs">Date and start time<input type="datetime-local" className={inputClass} value={form.scheduledStart} onChange={(e) => set("scheduledStart", e.target.value)} /></label>
        <label className="text-xs">Expected duration (minutes)<input type="number" min={5} max={1440} className={inputClass} value={form.expectedMinutes} onChange={(e) => set("expectedMinutes", Number(e.target.value))} /></label>
        <label className="text-xs">Anaesthesia<select className={inputClass} value={form.anaesthesiaType} onChange={(e) => set("anaesthesiaType", e.target.value)}><option>General</option><option>Spinal</option><option>Epidural</option><option>Regional block</option><option>Local</option><option>Sedation</option></select></label>
        <label className="text-xs md:col-span-2">Diagnosis<input className={inputClass} value={form.diagnosis} onChange={(e) => set("diagnosis", e.target.value)} /></label>
        <label className="text-xs md:col-span-3">Planned procedure<textarea rows={2} className={textareaClass} value={form.plannedProcedure} onChange={(e) => set("plannedProcedure", e.target.value)} /></label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold">Surgical team</legend>
        <div className="grid gap-2 md:grid-cols-3">
          {ROLES.map((role) => (
            <label key={role.key} className="text-xs">{role.label}
              <select className={inputClass} value={team[role.key] ?? ""} onChange={(e) => setTeam((t) => ({ ...t, [role.key]: e.target.value }))}>
                <option value="">—</option>
                {options?.staff.filter((s) => role.key.includes("NURSE") ? ["NURSE", "SURGEON", "DOCTOR"].includes(s.facilityRole) : s.surgical || ["SURGEON", "DOCTOR"].includes(s.facilityRole)).map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName} · {s.professionalTitle ?? s.facilityRole}{s.specialty ? ` · ${s.specialty}` : ""}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-3 md:grid-cols-4">
        <legend className="text-xs font-semibold">Preoperative and blood plan</legend>
        <label className="text-xs">Consent<select className={inputClass} value={form.consentStatus} onChange={(e) => set("consentStatus", e.target.value)}><option>PENDING</option><option>OBTAINED</option><option>EMERGENCY_EXCEPTION</option><option>REFUSED</option></select></label>
        <label className="text-xs">Preoperative assessment<select className={inputClass} value={form.preopAssessmentStatus} onChange={(e) => set("preopAssessmentStatus", e.target.value)}><option>PENDING</option><option>CLEARED</option><option>COMPLETED</option><option>FIT</option><option>NOT_REQUIRED</option></select></label>
        <label className="text-xs">Blood group<input className={inputClass} value={form.bloodGroup} onChange={(e) => set("bloodGroup", e.target.value)} placeholder="e.g. O" /></label>
        <label className="text-xs">Rhesus<input className={inputClass} value={form.rhesusFactor} onChange={(e) => set("rhesusFactor", e.target.value)} placeholder="+ / -" /></label>
        <label className="text-xs">Estimated blood loss (ml)<input type="number" min={0} className={inputClass} value={form.estimatedBloodLossMl} onChange={(e) => set("estimatedBloodLossMl", e.target.value)} /></label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.transfusionRequired} onChange={(e) => set("transfusionRequired", e.target.checked)} /> Transfusion anticipated</label>
        <label className="text-xs">Units requested<input type="number" min={0} max={50} className={inputClass} value={form.bloodUnitsRequested} onChange={(e) => set("bloodUnitsRequested", Number(e.target.value))} /></label>
        <label className="text-xs">Units crossmatched<input type="number" min={0} max={50} className={inputClass} value={form.bloodUnitsCrossmatched} onChange={(e) => set("bloodUnitsCrossmatched", Number(e.target.value))} /></label>
        <label className="flex items-center gap-2 text-xs md:col-span-2"><input type="checkbox" checked={form.bloodBankConfirmed} onChange={(e) => set("bloodBankConfirmed", e.target.checked)} /> Blood bank has confirmed availability</label>
        <label className="text-xs md:col-span-2">Postoperative destination<input className={inputClass} value={form.postopDestination} onChange={(e) => set("postopDestination", e.target.value)} /></label>
        <label className="text-xs md:col-span-4">Special requirements<textarea rows={2} className={textareaClass} value={form.specialRequirements} onChange={(e) => set("specialRequirements", e.target.value)} /></label>
      </fieldset>

      {error && <p role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive"><ShieldAlert className="h-4 w-4" />{error}</p>}
      {blockers.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
          {blockers.map((b) => <li key={b} className="flex gap-1"><AlertTriangle className="h-3.5 w-3.5" />{b}</li>)}
        </ul>
      )}
      {conflicts.length > 0 && (
        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
          <p className="font-semibold">Scheduling conflicts — an authorised override reason is required.</p>
          <ul className="space-y-1">{conflicts.map((c, i) => <li key={i}>· {c.message}</li>)}</ul>
          <label className="block">Override reason<textarea rows={2} className={textareaClass} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} /></label>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={check} disabled={!patientId || !form.name || busy}>Check conflicts</Button>
        <Button size="sm" onClick={submit} disabled={!patientId || form.name.trim().length < 2 || !team.LEAD_SURGEON || busy}>
          {busy ? "Saving…" : "Confirm schedule"}
        </Button>
      </div>
    </div>
  );
}
