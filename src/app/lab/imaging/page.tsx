"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DicomViewer, type ViewerInstance } from "@/components/imaging/dicom-viewer";

interface StudyRow { id: string; modality: string; bodyPart: string | null; description: string | null; studyDate: string | null; patientMatch: string; patient: { firstName: string; lastName: string; caseNumber: string } }
interface StudyDetail { id: string; patientMatch: string; patient: { firstName: string; lastName: string; caseNumber: string }; series: { id: string; description: string | null; instances: { id: string; mimeType: string; frames: number }[] }[] }

/** Imaging worklist and viewer: studies this facility performed or ordered, with the original images and access logging. */
export default function ImagingPage() {
  const [studies, setStudies] = useState<StudyRow[] | null>(null);
  const [selected, setSelected] = useState<StudyDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/facility/imaging/studies").then(async (res) => {
      if (!active) return;
      if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "Could not load studies");
      else setStudies((await res.json()).studies);
    });
    return () => { active = false; };
  }, []);

  async function open(id: string) {
    setError(null); setShare(null);
    const res = await fetch(`/api/facility/imaging/studies/${id}`);
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "Could not open the study"); return; }
    setSelected((await res.json()).study);
  }
  async function createShare() {
    if (!selected) return;
    const recipient = window.prompt("Who is this link for? (name or organisation)");
    if (!recipient) return;
    const res = await fetch(`/api/facility/imaging/studies/${selected.id}/share`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipient, hours: 72 }) });
    const body = await res.json().catch(() => ({}));
    setShare(res.ok ? `${body.url} (expires ${new Date(body.expiresAt).toLocaleString()}; shown once)` : body.error ?? "Could not create the link");
  }

  const instances: ViewerInstance[] = selected?.series.flatMap((s) => s.instances.map((i) => ({ id: i.id, url: `/api/facility/imaging/instances/${i.id}`, downloadUrl: `/api/facility/imaging/instances/${i.id}?download=1`, mimeType: i.mimeType, frames: i.frames }))) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4" data-testid="page-imaging">
      <h1 className="text-xl font-semibold">Imaging</h1>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader><CardTitle className="text-sm">Studies</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {studies === null && <p className="text-sm text-muted-foreground">Loading…</p>}
            {studies?.length === 0 && <p className="text-sm text-muted-foreground">No studies yet.</p>}
            {studies?.map((s) => (
              <button key={s.id} type="button" onClick={() => open(s.id)} className="w-full rounded-lg border border-border p-2 text-left text-sm hover:bg-muted" data-testid={`study-${s.id}`}>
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
