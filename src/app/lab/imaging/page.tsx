"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DicomViewer, type ViewerInstance } from "@/components/imaging/dicom-viewer";
import { PacsImport } from "@/components/imaging/pacs-import";
import { pacsImportEnabled } from "@/lib/imaging/features";

interface StudyRow { id: string; modality: string; bodyPart: string | null; description: string | null; studyDate: string | null; patientMatch: string; patient: { firstName: string; lastName: string; caseNumber: string } }
interface StudyDetail { id: string; patientMatch: string; patient: { firstName: string; lastName: string; caseNumber: string }; series: { id: string; description: string | null; instances: { id: string; mimeType: string; frames: number }[] }[] }

/** Imaging worklist and viewer: studies this facility performed or ordered, with the original images and access logging. */
export default function ImagingPage() {
  const [studies, setStudies] = useState<StudyRow[] | null>(null);
  const [selected, setSelected] = useState<StudyDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadStudies() {
      try {
        const res = await fetch("/api/facility/imaging/studies");
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Could not load studies");
        if (active) setStudies(body.studies);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "Could not load studies");
      }
    }
    void loadStudies();
    return () => { active = false; };
  }, [attempt]);

  async function open(id: string) {
    setError(null); setShare(null);
    try {
      const res = await fetch(`/api/facility/imaging/studies/${id}`);
      if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "Could not open the study"); return; }
      setSelected((await res.json()).study);
    } catch {
      setError("Could not open the study");
    }
  }
  async function createShare() {
    if (!selected) return;
    const recipient = window.prompt("Who is this link for? (name or organisation)");
    if (!recipient) return;
    try {
      const res = await fetch(`/api/facility/imaging/studies/${selected.id}/share`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipient, hours: 72 }) });
      const body = await res.json().catch(() => ({}));
      setShare(res.ok ? `${body.url} (expires ${new Date(body.expiresAt).toLocaleString()}; shown once)` : body.error ?? "Could not create the link");
    } catch {
      setError("Could not create the link");
    }
  }

  const instances: ViewerInstance[] = selected?.series.flatMap((s) => s.instances.map((i) => ({ id: i.id, url: `/api/facility/imaging/instances/${i.id}`, downloadUrl: `/api/facility/imaging/instances/${i.id}?download=1`, mimeType: i.mimeType, frames: i.frames }))) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6" data-testid="page-imaging">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Diagnostic workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Imaging</h1>
        <p className="mt-1 text-sm text-muted-foreground">Select a study to view its images and identity status.</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {pacsImportEnabled() && <PacsImport onImported={() => setAttempt((n) => n + 1)} />}
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader><CardTitle className="text-sm">Studies</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {studies === null && !loadError && <p role="status" className="text-sm text-muted-foreground">Loading studies…</p>}
            {loadError && (
              <div className="space-y-3">
                <p role="alert" className="text-sm text-destructive">{loadError}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => { setLoadError(null); setAttempt((n) => n + 1); }}>Try again</Button>
              </div>
            )}
            {studies?.length === 0 && <p className="text-sm text-muted-foreground">No studies yet.</p>}
            {studies?.map((s) => (
              <button key={s.id} type="button" onClick={() => open(s.id)} aria-pressed={selected?.id === s.id} className="w-full rounded-lg border border-border p-3 text-left text-sm hover:bg-muted aria-pressed:border-primary aria-pressed:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" data-testid={`study-${s.id}`}>
                <span className="font-medium">{s.modality}{s.bodyPart ? ` · ${s.bodyPart}` : ""}</span>
                <span className="block text-xs text-muted-foreground">{s.patient.lastName}, {s.patient.firstName} · {s.patient.caseNumber}</span>
                <span className="block text-xs text-muted-foreground">{s.studyDate ? new Date(s.studyDate).toLocaleDateString() : "No date"}{s.patientMatch !== "VERIFIED" ? " · needs identity review" : ""}</span>
              </button>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            {!selected ? <p className="text-sm text-muted-foreground">Select a study to view its images.</p> : (
              <div className="space-y-3">
                <DicomViewer instances={instances} patientBanner={`${selected.patient.lastName}, ${selected.patient.firstName} · ${selected.patient.caseNumber}`}
                  reviewWarning={selected.patientMatch !== "VERIFIED" ? "The patient details on these images did not match the chart. Confirm the identity before clinical use." : null} />
                <Button type="button" size="sm" variant="outline" onClick={createShare}>Share with an external specialist…</Button>
                {share && <p className="break-all text-xs" data-testid="share-link">{share}</p>}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
