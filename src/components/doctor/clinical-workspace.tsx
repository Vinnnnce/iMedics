"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChatPanel, type ChatContact } from "@/components/shared/chat-panel";
import { apiClient } from "@/lib/api-client";
import { Loader2, Mic } from "lucide-react";

export type WorkspacePatient = {
  id: string;
  name: string;
  caseNumber: string;
  age: number;
  gender: string;
  allergies: string[];
  conditions: string[];
  medications: string[];
};

export type WorkspaceResult = {
  id: string;
  title: string;
  status: string;
  date: string;
};

export type WorkspaceConsultation = {
  id: string;
  title: string;
  status: string;
  date: string;
};

type Props = {
  patient: WorkspacePatient;
  contacts: ChatContact[];
  consultations: WorkspaceConsultation[];
  labResults: WorkspaceResult[];
  appointmentId?: string;
};

function SummaryPanel({ patient }: { patient: WorkspacePatient }) {
  return (
    <div className="space-y-4">
      <Card className="beeline-card rounded-xl">
        <CardHeader className="border-b px-4 py-3">
          <CardTitle className="text-base">Patient history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-4 text-sm">
          <div>
            <p className="font-semibold">{patient.name}</p>
            <p className="text-xs text-muted-foreground">
              Case {patient.caseNumber} · Age {patient.age} · {patient.gender}
            </p>
          </div>
          <WorkspaceSummary label="Allergies" values={patient.allergies} fallback="No known allergies recorded" />
          <WorkspaceSummary label="Medical conditions" values={patient.conditions} fallback="None recorded" />
          <Button asChild variant="outline" className="w-full rounded-lg">
            <Link href={`/patients/${patient.id}/case-file`}>Open full case file</Link>
          </Button>
        </CardContent>
      </Card>
      <Card className="beeline-card rounded-xl">
        <CardHeader className="border-b px-4 py-3">
          <CardTitle className="text-base">Medications</CardTitle>
        </CardHeader>
        <CardContent className="p-4 text-sm">
          <WorkspaceSummary label="Current medications" values={patient.medications} fallback="None recorded" />
        </CardContent>
      </Card>
    </div>
  );
}

function WorkspaceSummary({ label, values, fallback }: { label: string; values: string[]; fallback: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
      {values.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {values.map((value) => (
            <Badge key={value} variant="outline" className="rounded-lg">
              {value}
            </Badge>
          ))}
        </div>
      ) : (
        <p>{fallback}</p>
      )}
    </div>
  );
}

interface OpenSession {
  id: string;
  status: "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED";
  appointmentId: string | null;
  soapDraft: Record<string, unknown> | null;
  consent: { recording: boolean; aiProcessing: boolean } | null;
  transcripts: { originalText: string | null; editedText: string | null }[];
}

function SessionControls({ patientId, appointmentId }: { patientId: string; appointmentId?: string }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<"NOT_STARTED" | "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED">("NOT_STARTED");
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [consultationId, setConsultationId] = useState<string | null>(null);
  const [soapReviewed, setSoapReviewed] = useState(false);
  const [soapDraft, setSoapDraft] = useState({
    subjective: "",
    objective: "",
    assessment: "",
    plan: "",
    missingInformation: [] as string[],
    contradictoryInformation: [] as string[],
  });

  // Resume an open session, e.g. one holding the transcript of a recorded call.
  useEffect(() => {
    let cancelled = false;
    Promise.resolve(apiClient.get<{ sessions?: OpenSession[] }>(`/consultations/sessions?patientId=${patientId}`))
      .then((data) => {
        const open = data?.sessions?.find((s) => (s.status === "ACTIVE" || s.status === "PAUSED") && (!appointmentId || s.appointmentId === appointmentId));
        if (cancelled || !open) return;
        // Restored together with the id, so autosave never writes a blank draft over a saved one.
        setSoapDraft((blank) => ({ ...blank, ...open.soapDraft }));
        setTranscript(open.transcripts[0]?.editedText ?? open.transcripts[0]?.originalText ?? "");
        setRecordingConsent(Boolean(open.consent?.recording));
        setAiConsent(Boolean(open.consent?.aiProcessing));
        setSessionId(open.id);
        setStatus(open.status);
      })
      .catch(() => { if (!cancelled) setError("Could not check for an open session. Reload before starting a new one."); });
    return () => { cancelled = true; };
  }, [patientId, appointmentId]);

  useEffect(() => {
    if (!sessionId || status === "COMPLETED" || status === "CANCELLED") return;
    const timer = window.setTimeout(() => {
      apiClient.patch(`/consultations/sessions/${sessionId}`, {
        soapDraft,
        draftReport: {
          status: "draft",
          requiresClinicianReview: true,
          ...soapDraft,
        },
      }).then(() => setSaved(true)).catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [sessionId, soapDraft, status]);

  const start = async () => {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await apiClient.post<{ session: { id: string; status: typeof status } }>(
        "/consultations/sessions",
        { patientId, appointmentId, consent: { recording: recordingConsent, aiProcessing: aiConsent } },
      );
      setSessionId(response.session.id);
      setStatus(response.session.status);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start the consultation session");
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (nextStatus: "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED") => {
    if (!sessionId) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiClient.patch<{ session: { status: typeof status } }>(
        `/consultations/sessions/${sessionId}`,
        { status: nextStatus },
      );
      setStatus(response.session.status);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update the consultation session");
    } finally {
      setBusy(false);
    }
  };

  const saveTranscript = async () => {
    if (!sessionId || !transcript.trim()) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await apiClient.post(`/consultations/sessions/${sessionId}/transcript`, {
        originalText: transcript,
        editedText: transcript,
        provider: "MANUAL",
      });
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the transcript");
    } finally {
      setBusy(false);
    }
  };

  const generateSoapDraft = async () => {
    if (!sessionId) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiClient.post<{ draft: typeof soapDraft }>(
        `/consultations/sessions/${sessionId}/structure`,
      );
      setSoapDraft({
        subjective: response.draft.subjective,
        objective: response.draft.objective,
        assessment: response.draft.assessment,
        plan: response.draft.plan,
        missingInformation: response.draft.missingInformation,
        contradictoryInformation: response.draft.contradictoryInformation,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not generate a SOAP draft");
    } finally {
      setBusy(false);
    }
  };

  const saveReviewedSoap = async () => {
    if (!sessionId) return;
    setBusy(true);
    setError("");
    try {
      await apiClient.patch(`/consultations/sessions/${sessionId}`, {
        status: status === "PAUSED" ? "PAUSED" : "ACTIVE",
        soapDraft: {
          ...soapDraft,
          sourceNotice: "AI draft — reviewed by clinician",
        },
        draftReport: {
          status: "draft",
          requiresClinicianReview: true,
          ...soapDraft,
          sourceNotice: "AI draft — reviewed by clinician",
        },
      });
      setSaved(true);
      setSoapReviewed(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the reviewed SOAP draft");
    } finally {
      setBusy(false);
    }
  };

  const createConsultationDraft = async () => {
    if (!sessionId) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiClient.post<{ consultationId: string }>(
        `/consultations/sessions/${sessionId}/report`,
      );
      setConsultationId(response.consultationId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the consultation draft");
    } finally {
      setBusy(false);
    }
  };

  const inactive = status === "COMPLETED" || status === "CANCELLED";

  return (
    <section className="space-y-3 rounded-lg border p-3" aria-labelledby="ai-notes-heading">
      <div className="flex items-center justify-between gap-2">
        <h3 id="ai-notes-heading" className="flex items-center gap-2 font-semibold">
          <Mic className="h-4 w-4" /> AI notes
        </h3>
        <Badge variant="outline" className="rounded-lg">
          {status === "NOT_STARTED" ? "Not started" : status.charAt(0) + status.slice(1).toLowerCase()}
        </Badge>
      </div>

      {status === "NOT_STARTED" ? (
        <div className="space-y-2">
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={recordingConsent}
              onChange={(event) => setRecordingConsent(event.target.checked)}
              className="mt-0.5"
            />
            <span>I have obtained the patient&apos;s consent to record this consultation.</span>
          </label>
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={aiConsent}
              disabled={!recordingConsent}
              onChange={(event) => setAiConsent(event.target.checked)}
              className="mt-0.5"
            />
            <span>I have obtained consent for approved AI processing of the transcript.</span>
          </label>
          <Button type="button" size="sm" className="rounded-lg" onClick={start} disabled={busy || !recordingConsent}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Start AI notes
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            No external transcription provider is connected. Capture text only after the patient&apos;s consent is recorded.
          </p>
          <label htmlFor="consultation-transcript" className="text-xs font-medium">
            Transcript / dictated text
          </label>
          <textarea
            id="consultation-transcript"
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            disabled={inactive || busy}
            maxLength={100000}
            className="min-h-28 w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            {status === "ACTIVE" && (
              <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={busy} onClick={() => changeStatus("PAUSED")}>
                Pause
              </Button>
            )}
            {status === "PAUSED" && (
              <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={busy} onClick={() => changeStatus("ACTIVE")}>
                Resume
              </Button>
            )}
            {!inactive && (
              <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={busy || !transcript.trim()} onClick={saveTranscript}>
                Save transcript
              </Button>
            )}
            {!inactive && aiConsent && saved && (
              <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={busy} onClick={generateSoapDraft}>
                Generate SOAP draft
              </Button>
            )}
            {!inactive && (
              <Button type="button" size="sm" className="rounded-lg" disabled={busy} onClick={() => changeStatus("COMPLETED")}>
                End notes
              </Button>
            )}
          </div>
          {(soapDraft.subjective || soapDraft.objective || soapDraft.assessment || soapDraft.plan) && !inactive && (
            <div className="space-y-3 border-t pt-3">
              <div>
                <p className="font-semibold">SOAP draft — clinician review required</p>
                <p className="text-xs text-muted-foreground">
                  This is not a final report. Review and correct every field before saving or finalizing.
                </p>
              </div>
              {([
                ["subjective", "Subjective"],
                ["objective", "Objective"],
                ["assessment", "Assessment"],
                ["plan", "Plan"],
              ] as const).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <label htmlFor={`soap-${key}`} className="text-xs font-medium">{label}</label>
                  <textarea
                    id={`soap-${key}`}
                    value={soapDraft[key]}
                    maxLength={5000}
                    disabled={busy}
                    onChange={(event) => setSoapDraft((current) => ({ ...current, [key]: event.target.value }))}
                    className="min-h-20 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </div>
              ))}
              {soapDraft.missingInformation.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Missing information</p>
                  <ul className="mt-1 list-disc pl-5 text-xs">
                    {soapDraft.missingInformation.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              )}
              {soapDraft.contradictoryInformation.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Contradictory information</p>
                  <ul className="mt-1 list-disc pl-5 text-xs">
                    {soapDraft.contradictoryInformation.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              )}
              <Button type="button" size="sm" className="rounded-lg" disabled={busy} onClick={saveReviewedSoap}>
                Save reviewed draft
              </Button>
              {soapReviewed && (
                <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={busy} onClick={createConsultationDraft}>
                  Create consultation report draft
                </Button>
              )}
              {consultationId && (
                <Link
                  href={`/doctor/consultations?consultationId=${consultationId}`}
                  className={buttonVariants({ variant: "outline", size: "sm", className: "rounded-lg" })}
                >
                  Open consultation draft
                </Link>
              )}
            </div>
          )}
          {saved && <p className="text-xs text-emerald-700">Transcript saved.</p>}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </section>
  );
}

function DocumentationPanel({
  patient,
  consultations,
  appointmentId,
}: Pick<Props, "patient" | "consultations" | "appointmentId">) {
  return (
    <Card className="beeline-card h-full rounded-xl">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="text-base">Visit notes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 p-4 text-sm">
        <SessionControls patientId={patient.id} appointmentId={appointmentId} />
        <div className="grid grid-cols-2 gap-2">
          <Link href={`/doctor/consultations?patientId=${patient.id}`} className={buttonVariants({ variant: "outline", size: "sm", className: "rounded-lg" })}>
            Open reports
          </Link>
          <Link href="/doctor/lab-requests" className={buttonVariants({ variant: "outline", size: "sm", className: "rounded-lg" })}>
            Results
          </Link>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Recent consultations</p>
          {consultations.length === 0 ? (
            <p className="text-muted-foreground">No consultations recorded.</p>
          ) : (
            <div className="space-y-2">
              {consultations.map((item) => (
                <div key={item.id} className="rounded-lg border p-2">
                  <p className="font-medium">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.status} · {item.date}</p>
                </div>
              ))}
            </div>
          )}
        </div>

      </CardContent>
    </Card>
  );
}

function LaboratoryResultsPanel({ results }: { results: WorkspaceResult[] }) {
  return (
    <Card className="beeline-card rounded-xl border-border/80 shadow-none">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="text-base">Recent lab results</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 p-4 text-sm">
        {results.length === 0 ? (
          <p className="text-muted-foreground">No laboratory results recorded.</p>
        ) : (
          results.map((item) => (
            <div key={item.id} className="rounded-lg border p-2">
              <p className="font-medium">{item.title}</p>
              <p className="text-xs text-muted-foreground">{item.status} · {item.date}</p>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function ClinicalWorkspace({
  patient,
  contacts,
  consultations,
  labResults,
  appointmentId,
}: Props) {
  const patientPanel = <SummaryPanel patient={patient} />;
  const chatPanel = (
    <div className="min-w-0 space-y-4">
      <Card className="beeline-card rounded-xl">
        <CardHeader className="border-b px-4 py-3">
          <CardTitle className="text-base">Consultation messages</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <p className="px-4 pt-3 text-xs text-muted-foreground">Secure messaging is available. Video consultations are not available yet.</p>
          {appointmentId && (
            <p className="px-4 pb-3 text-xs text-muted-foreground">Linked appointment: {appointmentId}</p>
          )}
          <ChatPanel startKey="patientId" contacts={contacts} layout="stacked" />
        </CardContent>
      </Card>
      <LaboratoryResultsPanel results={labResults} />
    </div>
  );
  const documentationPanel = (
    <DocumentationPanel
      patient={patient}
      consultations={consultations}
      appointmentId={appointmentId}
    />
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:hidden">
        <Tabs defaultValue="notes" className="w-full">
          <TabsList variant="line" className="grid w-full grid-cols-3">
            <TabsTrigger value="patient">History</TabsTrigger>
            <TabsTrigger value="notes">Visit notes</TabsTrigger>
            <TabsTrigger value="chat">Consultation</TabsTrigger>
          </TabsList>
          <TabsContent value="patient">{patientPanel}</TabsContent>
          <TabsContent value="chat">{chatPanel}</TabsContent>
          <TabsContent value="notes">{documentationPanel}</TabsContent>
        </Tabs>
      </div>

      <div className="hidden min-h-[680px] grid-cols-[minmax(0,240px)_minmax(0,1fr)_minmax(0,300px)] items-start gap-4 xl:grid">
        {patientPanel}
        {documentationPanel}
        {chatPanel}
      </div>
    </>
  );
}
