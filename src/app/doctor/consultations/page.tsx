"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Icd10Picker, type Icd10Selection } from "@/components/doctor/icd10-picker";
import { ConsultationTemplatePicker } from "@/components/doctor/consultation-tools";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  ClipboardList, Plus, Trash2, Save, FileText, Activity,
  HeartPulse, FlaskConical, Pill, Stethoscope, CheckCircle2,
  Loader2, Download, Pencil, History, X,
} from "lucide-react";
import Link from "next/link";

type PatientOption = {
  id: string;
  name: string;
  caseNumber: string;
  dateOfBirth: string | null;
  sex: string | null;
};

type Medication = {
  name: string;
  dose: string;
  frequency: string;
  duration: string;
  instructions: string;
};

type Symptom = { name: string; duration: string; severity: string };

type Vitals = {
  bloodPressure: string;
  heartRate: string;
  temperature: string;
  respiratoryRate: string;
  spo2: string;
  weight: string;
  height: string;
};

type ConsultationRecord = {
  id: string;
  chiefComplaint: string | null;
  diagnosis: string | null;
  icd: { code: string; description: string } | null;
  status: string;
  createdAt: string;
  followUpDate: string | null;
  patient: { id: string; name: string; caseNumber: string };
  doctor: { id: string; name: string };
  revision: number;
  amendedAt: string | null;
};

type FullConsultation = ConsultationRecord & {
  historyPresentIllness: string | null;
  pastMedicalHistory: string | null;
  symptoms: { name?: string; duration?: string; severity?: string }[];
  vitals: Record<string, string>;
  examination: string | null;
  differentialDiagnosis: string | null;
  labFindings: string | null;
  imagingFindings: string | null;
  treatmentPlan: string | null;
  recommendations: string | null;
  notes: string | null;
  prescriptions: { items: { drugName: string; dose: string | null; frequency: string | null; duration: string | null; instructions: string | null }[] }[];
};

type RevisionEntry = {
  id: string;
  revision: number;
  reason: string | null;
  createdAt: string;
  snapshot: { chiefComplaint?: string | null; diagnosis?: string | null; icd?: { code: string; description: string } | null; treatmentPlan?: string | null };
};

const emptyVitals: Vitals = {
  bloodPressure: "", heartRate: "", temperature: "",
  respiratoryRate: "", spo2: "", weight: "", height: "",
};

const emptyMedication: Medication = {
  name: "", dose: "", frequency: "", duration: "", instructions: "",
};

export default function DoctorConsultationsPage() {
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [patientId, setPatientId] = useState("");
  const [reports, setReports] = useState<ConsultationRecord[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Report form state
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [historyPresentIllness, setHistoryPresentIllness] = useState("");
  const [pastMedicalHistory, setPastMedicalHistory] = useState("");
  const [symptoms, setSymptoms] = useState<Symptom[]>([{ name: "", duration: "", severity: "mild" }]);
  const [vitals, setVitals] = useState<Vitals>(emptyVitals);
  const [examination, setExamination] = useState("");
  const [icd, setIcd] = useState<Icd10Selection | null>(null);
  const [differentialDiagnosis, setDifferentialDiagnosis] = useState("");
  const [labFindings, setLabFindings] = useState("");
  const [imagingFindings, setImagingFindings] = useState("");
  const [medications, setMedications] = useState<Medication[]>([{ ...emptyMedication }]);
  const [treatmentPlan, setTreatmentPlan] = useState("");
  const [recommendations, setRecommendations] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [notes, setNotes] = useState("");

  // Review / amend state: set when an existing report is loaded into the form.
  const [editing, setEditing] = useState<{ id: string; status: string; revision: number } | null>(null);
  const [amendmentReason, setAmendmentReason] = useState("");
  const [history, setHistory] = useState<RevisionEntry[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [loadingReport, setLoadingReport] = useState<string | null>(null);
  const isAmendment = editing?.status === "finalized";

  const fetchPatients = useCallback(async (): Promise<PatientOption[]> => {
    const res = await fetch("/api/patients?limit=100");
    const data = await res.json();
    return (data.patients || []).map(
      (p: { id: string; firstName: string; lastName: string; caseNumber: string; dateOfBirth: string; gender: string }) => ({
        id: p.id,
        name: `${p.firstName} ${p.lastName}`,
        caseNumber: p.caseNumber,
        dateOfBirth: p.dateOfBirth,
        sex: p.gender,
      }),
    );
  }, []);

  const fetchReports = useCallback(async (): Promise<ConsultationRecord[]> => {
    const res = await fetch("/api/consultations");
    const data = await res.json();
    return data.consultations || [];
  }, []);

  // Reload after saving (called from an event handler).
  const loadReports = useCallback(async () => {
    try {
      setReports(await fetchReports());
    } catch {
      // non-fatal
    }
  }, [fetchReports]);

  // Initial load: state is only set from promise callbacks, never synchronously in the effect.
  useEffect(() => {
    let cancelled = false;
    fetchPatients()
      .then((list) => {
        if (!cancelled) setPatients(list);
      })
      .catch(() => {
        if (!cancelled) setError("Failed to load patients.");
      })
      .finally(() => {
        if (!cancelled) setLoadingPatients(false);
      });
    fetchReports()
      .then((list) => {
        if (!cancelled) setReports(list);
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPatients, fetchReports]);

  const resetForm = () => {
    setChiefComplaint(""); setHistoryPresentIllness(""); setPastMedicalHistory("");
    setSymptoms([{ name: "", duration: "", severity: "mild" }]);
    setVitals(emptyVitals); setExamination(""); setIcd(null);
    setDifferentialDiagnosis(""); setLabFindings(""); setImagingFindings("");
    setMedications([{ ...emptyMedication }]); setTreatmentPlan("");
    setRecommendations(""); setFollowUpDate(""); setNotes("");
    setEditing(null); setAmendmentReason(""); setHistory(null);
  };

  /** Loads a saved report into the form so the doctor can review and edit it. */
  const loadForEdit = async (id: string) => {
    setError(""); setMessage(""); setLoadingReport(id); setHistory(null);
    try {
      const res = await fetch(`/api/consultations/${id}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not open the report.");
        return;
      }
      const c = data.consultation as FullConsultation;
      setPatientId(c.patient.id);
      setChiefComplaint(c.chiefComplaint ?? "");
      setHistoryPresentIllness(c.historyPresentIllness ?? "");
      setPastMedicalHistory(c.pastMedicalHistory ?? "");
      const loadedSymptoms = (c.symptoms ?? []).filter((x) => x.name).map((x) => ({ name: x.name ?? "", duration: x.duration ?? "", severity: x.severity ?? "mild" }));
      setSymptoms(loadedSymptoms.length ? loadedSymptoms : [{ name: "", duration: "", severity: "mild" }]);
      setVitals({ ...emptyVitals, ...(c.vitals ?? {}) });
      setExamination(c.examination ?? "");
      setIcd(c.icd ? { code: c.icd.code, description: c.icd.description } : null);
      setDifferentialDiagnosis(c.differentialDiagnosis ?? "");
      setLabFindings(c.labFindings ?? "");
      setImagingFindings(c.imagingFindings ?? "");
      const meds = (c.prescriptions ?? []).flatMap((p) => p.items).map((i) => ({
        name: i.drugName, dose: i.dose ?? "", frequency: i.frequency ?? "", duration: i.duration ?? "", instructions: i.instructions ?? "",
      }));
      setMedications(meds.length ? meds : [{ ...emptyMedication }]);
      setTreatmentPlan(c.treatmentPlan ?? "");
      setRecommendations(c.recommendations ?? "");
      setFollowUpDate(c.followUpDate ? c.followUpDate.slice(0, 10) : "");
      setNotes(c.notes ?? "");
      setAmendmentReason("");
      setEditing({ id: c.id, status: c.status, revision: c.revision });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Could not open the report. Please try again.");
    } finally {
      setLoadingReport(null);
    }
  };

  const loadHistory = async () => {
    if (!editing) return;
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/consultations/${editing.id}/revisions`);
      const data = await res.json();
      setHistory(res.ok ? (data.revisions as RevisionEntry[]) : []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  /**
   * Saves the form: creates a report, or — when an existing report is loaded —
   * updates the draft, finalizes it, or records an amendment of a finalized one.
   */
  const handleSave = async (status: "draft" | "finalized") => {
    setError(""); setMessage("");
    if (!editing && !patientId) {
      setError("Select a patient first.");
      return;
    }
    if (status === "finalized" && !icd) {
      setError("Select an ICD-10 diagnosis before saving the report.");
      return;
    }
    if (isAmendment && amendmentReason.trim().length < 5) {
      setError("Give a short reason for amending this finalized report.");
      return;
    }
    setSaving(true);
    try {
      const fields = {
        chiefComplaint,
        historyPresentIllness,
        pastMedicalHistory,
        symptoms: symptoms.filter((s) => s.name.trim()),
        vitals,
        examination,
        ...(icd ? { icdCode: icd.code } : {}),
        differentialDiagnosis,
        labFindings,
        imagingFindings,
        treatmentPlan,
        recommendations,
        notes,
      };
      const meds = medications.filter((m) => m.name.trim());

      let res: Response;
      if (editing) {
        res = await fetch(`/api/consultations/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isAmendment
              ? { ...fields, followUpDate, amendmentReason: amendmentReason.trim() }
              : { ...fields, followUpDate, medications: meds, status },
          ),
        });
      } else {
        res = await fetch("/api/consultations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ patientId, ...fields, followUpDate: followUpDate || undefined, medications: meds, status }),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save the consultation report.");
        return;
      }
      const name = data.consultation.patient.name;
      setMessage(
        isAmendment
          ? `Report for ${name} amended (revision ${data.consultation.revision}). The patient has been notified.`
          : status === "draft"
            ? `Draft saved for ${name}.`
            : `Consultation report saved for ${name}.`,
      );
      resetForm();
      loadReports();
    } catch {
      setError("Failed to save the consultation report. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const selectedPatient = patients.find((p) => p.id === patientId);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">Write Consultation</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Record a structured consultation report after consulting a patient — complaints, anamnesis, examination with vitals, diagnosis, laboratory and diagnostic findings, prescriptions, and treatment plan.
          </p>
        </div>
      </div>

      {message && (
        <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm" data-testid="text-report-saved">
          <CheckCircle2 className="h-4 w-4 text-success shrink-0" /> {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm" data-testid="text-report-error">
          {error}
        </div>
      )}

      {editing && (
        <div className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm space-y-3" data-testid="banner-editing-report">
          <div className="flex flex-wrap items-center gap-2">
            <Pencil className="h-4 w-4 shrink-0" />
            <span className="font-medium">
              {isAmendment ? `Amending a finalized report (revision ${editing.revision})` : "Editing a draft report"}
            </span>
            <div className="ml-auto flex gap-2">
              {editing.revision > 1 && (
                <Button variant="outline" size="sm" className="rounded-lg" onClick={loadHistory} disabled={historyLoading}>
                  {historyLoading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <History className="h-4 w-4 mr-1" />} History
                </Button>
              )}
              <Button variant="outline" size="sm" className="rounded-lg" onClick={resetForm}>
                <X className="h-4 w-4 mr-1" /> Cancel
              </Button>
            </div>
          </div>
          {isAmendment && (
            <p className="text-xs text-muted-foreground">
              The previous version is kept as revision {editing.revision} and the patient is notified. Medications are managed from the Prescriptions page.
            </p>
          )}
          {history && (
            <ul className="space-y-2 border-t border-border pt-3" data-testid="list-revision-history">
              {history.length === 0 && <li className="text-xs text-muted-foreground">No earlier versions.</li>}
              {history.map((h) => (
                <li key={h.id} className="text-xs">
                  <span className="font-semibold">Revision {h.revision}</span>
                  <span className="text-muted-foreground"> · replaced {new Date(h.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</span>
                  {h.reason && <span> — {h.reason}</span>}
                  <div className="text-muted-foreground">
                    {h.snapshot.icd ? `${h.snapshot.icd.code} ${h.snapshot.icd.description}` : h.snapshot.diagnosis || "No diagnosis"}
                    {h.snapshot.chiefComplaint ? ` · ${h.snapshot.chiefComplaint}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Patient selector */}
      <Card className="beeline-card overflow-hidden">
        <CardHeader className="border-b bg-muted/20 px-5 py-4">
          <CardTitle className="text-lg">Patient</CardTitle>
          <p className="text-sm text-muted-foreground">Select the patient for this consultation report.</p>
        </CardHeader>
        <CardContent className="space-y-3 p-5">
          {!loadingPatients && patients.length === 0 && (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">No patients are available in your care yet.</p>
              <Link
                href="/patients/new"
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-auto"
              >
                <Plus className="h-4 w-4" /> Add patient
              </Link>
            </div>
          )}
          <Select value={patientId} onValueChange={(v) => setPatientId(v || "")} disabled={Boolean(editing)}>
            <SelectTrigger className="rounded-lg" data-testid="select-patient">
              <SelectValue placeholder={loadingPatients ? "Loading patients..." : "Select patient"} />
            </SelectTrigger>
            <SelectContent>
              {patients.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name} — {p.caseNumber}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedPatient && (
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
              {selectedPatient.dateOfBirth && (
                <span className="status-badge bg-muted">DOB: {new Date(selectedPatient.dateOfBirth).toLocaleDateString()}</span>
              )}
              {selectedPatient.sex && <span className="status-badge bg-muted">Sex: {selectedPatient.sex}</span>}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Chief complaint & anamnesis */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Stethoscope className="h-5 w-5 text-foreground" />
            Complaints & Anamnesis
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ConsultationTemplatePicker
            onApply={scaffold => {
              setHistoryPresentIllness(scaffold.history);
              setExamination(scaffold.examination);
              setNotes(scaffold.notes);
            }}
            getCurrent={() => ({
              history: historyPresentIllness,
              examination,
              notes,
            })}
          />
          <div className="space-y-2">
            <Label htmlFor="chiefComplaint">Chief Complaint</Label>
            <Input
              id="chiefComplaint"
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              placeholder="e.g. Chest pain on exertion for 3 days"
              className="rounded-lg"
              data-testid="input-chief-complaint"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="hpi">History of Present Illness</Label>
            <Textarea
              id="hpi"
              value={historyPresentIllness}
              onChange={(e) => setHistoryPresentIllness(e.target.value)}
              placeholder="Onset, duration, character, aggravating and relieving factors, associated symptoms..."
              className="rounded-lg"
              rows={3}
              data-testid="input-hpi"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pmh">Past Medical History, Allergies, Family & Social History</Label>
            <Textarea
              id="pmh"
              value={pastMedicalHistory}
              onChange={(e) => setPastMedicalHistory(e.target.value)}
              placeholder="Chronic conditions, previous surgeries, medications, allergies, family and social history..."
              className="rounded-lg"
              rows={3}
              data-testid="input-pmh"
            />
          </div>

          {/* Symptoms */}
          <div className="space-y-2">
            <Label>Symptoms</Label>
            <div className="space-y-2">
              {symptoms.map((symptom, i) => (
                <div key={i} className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={symptom.name}
                    onChange={(e) => setSymptoms((prev) => prev.map((s, j) => j === i ? { ...s, name: e.target.value } : s))}
                    placeholder="Symptom (e.g. headache)"
                    className="rounded-lg flex-1"
                    data-testid={`input-symptom-${i}`}
                  />
                  <Input
                    value={symptom.duration}
                    onChange={(e) => setSymptoms((prev) => prev.map((s, j) => j === i ? { ...s, duration: e.target.value } : s))}
                    placeholder="Duration (e.g. 3 days)"
                    className="rounded-lg sm:w-44"
                  />
                  <Select
                    value={symptom.severity}
                    onValueChange={(v) => setSymptoms((prev) => prev.map((s, j) => j === i ? { ...s, severity: v || "mild" } : s))}
                  >
                    <SelectTrigger className="rounded-lg sm:w-32"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mild">Mild</SelectItem>
                      <SelectItem value="moderate">Moderate</SelectItem>
                      <SelectItem value="severe">Severe</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-lg self-start sm:self-auto"
                    onClick={() => setSymptoms((prev) => prev.length === 1 ? [{ name: "", duration: "", severity: "mild" }] : prev.filter((_, j) => j !== i))}
                    aria-label={`Remove symptom ${i + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg"
              onClick={() => setSymptoms((prev) => [...prev, { name: "", duration: "", severity: "mild" }])}
              data-testid="button-add-symptom"
            >
              <Plus className="h-4 w-4 mr-1" /> Add Symptom
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Vitals & examination */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <HeartPulse className="h-5 w-5 text-foreground" />
            Objective Examination & Vitals
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {([
              ["bloodPressure", "Blood Pressure", "e.g. 120/80 mmHg"],
              ["heartRate", "Heart Rate", "e.g. 72 bpm"],
              ["temperature", "Temperature", "e.g. 36.8 °C"],
              ["respiratoryRate", "Respiratory Rate", "e.g. 16 /min"],
              ["spo2", "SpO₂", "e.g. 98 %"],
              ["weight", "Weight", "e.g. 70 kg"],
              ["height", "Height", "e.g. 175 cm"],
            ] as [keyof Vitals, string, string][]).map(([key, label, placeholder]) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`vital-${key}`} className="text-xs">{label}</Label>
                <Input
                  id={`vital-${key}`}
                  value={vitals[key]}
                  onChange={(e) => setVitals((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder={placeholder}
                  className="rounded-lg"
                  data-testid={`input-vital-${key}`}
                />
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="examination">Physical Examination Findings</Label>
            <Textarea
              id="examination"
              value={examination}
              onChange={(e) => setExamination(e.target.value)}
              placeholder="General condition, inspection, palpation, auscultation, systems review..."
              className="rounded-lg"
              rows={3}
              data-testid="input-examination"
            />
          </div>
        </CardContent>
      </Card>

      {/* Diagnosis */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ClipboardList className="h-5 w-5 text-foreground" />
            Diagnosis
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Diagnosis (ICD-10) *</Label>
            <Icd10Picker value={icd} onChange={setIcd} />
            <p className="text-xs text-muted-foreground">
              Search by code or name and pick the one code that best describes this consultation. Other conditions considered go in the differential diagnosis below.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="differential">Differential Diagnosis</Label>
            <Textarea
              id="differential"
              value={differentialDiagnosis}
              onChange={(e) => setDifferentialDiagnosis(e.target.value)}
              placeholder="Alternative diagnoses considered..."
              className="rounded-lg"
              rows={2}
              data-testid="input-differential"
            />
          </div>
        </CardContent>
      </Card>

      {/* Lab & diagnostics */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FlaskConical className="h-5 w-5 text-foreground" />
            Laboratory & Diagnostic Findings
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="labFindings">Laboratory Results</Label>
            <Textarea
              id="labFindings"
              value={labFindings}
              onChange={(e) => setLabFindings(e.target.value)}
              placeholder="Relevant blood, urine, stool or swab analysis results..."
              className="rounded-lg"
              rows={3}
              data-testid="input-lab-findings"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="imagingFindings">Imaging / Instrumental Findings</Label>
            <Textarea
              id="imagingFindings"
              value={imagingFindings}
              onChange={(e) => setImagingFindings(e.target.value)}
              placeholder="X-ray, CT, MRI, ultrasound results..."
              className="rounded-lg"
              rows={3}
              data-testid="input-imaging-findings"
            />
          </div>
        </CardContent>
      </Card>

      {/* Prescriptions (not changed by an amendment) */}
      {!isAmendment && (
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Pill className="h-5 w-5 text-foreground" />
            Prescriptions
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {medications.map((med, i) => (
            <div key={i} className="space-y-2 p-3 rounded-lg border border-border bg-muted/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">Medication {i + 1}</span>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-lg h-7"
                  onClick={() => setMedications((prev) => prev.length === 1 ? [{ ...emptyMedication }] : prev.filter((_, j) => j !== i))}
                  aria-label={`Remove medication ${i + 1}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <Input
                  value={med.name}
                  onChange={(e) => setMedications((prev) => prev.map((m, j) => j === i ? { ...m, name: e.target.value } : m))}
                  placeholder="Drug name (e.g. Amlodipine)"
                  className="rounded-lg"
                  data-testid={`input-med-name-${i}`}
                />
                <Input
                  value={med.dose}
                  onChange={(e) => setMedications((prev) => prev.map((m, j) => j === i ? { ...m, dose: e.target.value } : m))}
                  placeholder="Dose (e.g. 5 mg)"
                  className="rounded-lg"
                />
                <Input
                  value={med.frequency}
                  onChange={(e) => setMedications((prev) => prev.map((m, j) => j === i ? { ...m, frequency: e.target.value } : m))}
                  placeholder="Frequency (e.g. once daily)"
                  className="rounded-lg"
                />
                <Input
                  value={med.duration}
                  onChange={(e) => setMedications((prev) => prev.map((m, j) => j === i ? { ...m, duration: e.target.value } : m))}
                  placeholder="Duration (e.g. 30 days)"
                  className="rounded-lg"
                />
              </div>
              <Input
                value={med.instructions}
                onChange={(e) => setMedications((prev) => prev.map((m, j) => j === i ? { ...m, instructions: e.target.value } : m))}
                placeholder="Instructions (e.g. take in the morning after food)"
                className="rounded-lg"
              />
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            className="rounded-lg"
            onClick={() => setMedications((prev) => [...prev, { ...emptyMedication }])}
            data-testid="button-add-medication"
          >
            <Plus className="h-4 w-4 mr-1" /> Add Medication
          </Button>
        </CardContent>
      </Card>
      )}

      {/* Plan & recommendations */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="h-5 w-5 text-foreground" />
            Treatment Plan & Recommendations
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="treatment">Treatment Plan</Label>
            <Textarea
              id="treatment"
              value={treatmentPlan}
              onChange={(e) => setTreatmentPlan(e.target.value)}
              placeholder="Prescribed treatment, referrals, lifestyle advice..."
              className="rounded-lg"
              rows={3}
              data-testid="input-treatment-plan"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recommendations">Recommendations</Label>
            <Textarea
              id="recommendations"
              value={recommendations}
              onChange={(e) => setRecommendations(e.target.value)}
              placeholder="Advice for the patient, warning signs to watch for..."
              className="rounded-lg"
              rows={2}
              data-testid="input-recommendations"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="followUp">Follow-up Date</Label>
              <Input
                id="followUp"
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="rounded-lg"
                data-testid="input-follow-up"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Additional Notes</Label>
              <Input
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any additional remarks"
                className="rounded-lg"
                data-testid="input-notes"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {isAmendment && (
        <Card className="beeline-card">
          <CardContent className="pt-6 space-y-2">
            <Label htmlFor="amendmentReason">Reason for amendment (required)</Label>
            <Input
              id="amendmentReason"
              value={amendmentReason}
              onChange={(e) => setAmendmentReason(e.target.value)}
              placeholder="e.g. Corrected the dose after reviewing the lab result"
              className="rounded-lg"
              maxLength={500}
              data-testid="input-amendment-reason"
            />
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        {!isAmendment && (
          <Button
            variant="outline"
            onClick={() => handleSave("draft")}
            disabled={saving || (!editing && !patientId)}
            className="h-12 w-full rounded-lg text-base font-semibold sm:w-48"
            data-testid="button-save-draft"
          >
            <Save className="h-5 w-5 mr-2" /> Save draft
          </Button>
        )}
        <Button
          onClick={() => handleSave("finalized")}
          disabled={saving || (!editing && !patientId)}
          className="h-12 w-full flex-1 rounded-lg bg-foreground text-base font-bold text-background hover:bg-foreground/90 disabled:opacity-50"
          data-testid="button-save-report"
        >
          {saving ? (
            <><Loader2 className="h-5 w-5 mr-2 animate-spin" /> Saving Report…</>
          ) : (
            <><CheckCircle2 className="h-5 w-5 mr-2" /> {isAmendment ? "Save amendment" : editing ? "Finalize report" : "Save Consultation Report"}</>
          )}
        </Button>
      </div>

      {/* Saved reports */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileText className="h-5 w-5 text-foreground" />
            Recent Consultation Reports
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {reports.length === 0 && (
            <p className="text-sm text-muted-foreground">No consultation reports yet. Saved reports will appear here.</p>
          )}
          {reports.slice(0, 20).map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-2 border-b border-border last:border-0 flex-wrap">
              <div className="icon-badge h-8 w-8 bg-muted">
                <FileText className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {r.patient.name} — {r.diagnosis || "No diagnosis recorded"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {r.icd ? `ICD-10 ${r.icd.code} · ` : ""}
                  {new Date(r.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                  {r.followUpDate ? ` · Follow-up: ${new Date(r.followUpDate).toLocaleDateString()}` : ""}
                </p>
              </div>
              <span className={`status-badge ${r.status === "finalized" ? "bg-muted text-foreground" : "bg-muted text-muted-foreground"}`}>
                {r.status}{r.revision > 1 ? ` · amended (r${r.revision})` : ""}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => loadForEdit(r.id)}
                  disabled={loadingReport === r.id}
                  data-testid={`button-review-${r.id}`}
                >
                  {loadingReport === r.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Pencil className="h-4 w-4 mr-1" />}
                  {r.status === "finalized" ? "Review / amend" : "Edit"}
                </Button>
                <a
                  href={`/api/consultations/${r.id}/pdf`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-3 text-xs font-medium hover:bg-accent"
                  aria-label={`Download PDF of ${r.patient.name}'s report`}
                  data-testid={`link-pdf-${r.id}`}
                >
                  <Download className="h-4 w-4" /> PDF
                </a>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground text-center pb-2">
        The consultation report structure follows the electronic medical record format of the Medic1905 standard — complaints, anamnesis, objective examination with vitals, diagnosis,
        laboratory and diagnostic findings, prescriptions, and treatment plan.
      </p>
    </div>
  );
}
