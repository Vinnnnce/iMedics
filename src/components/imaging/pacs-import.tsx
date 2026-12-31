"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, ApiError } from "@/lib/api-client";
import type { RemoteStudy } from "@/lib/imaging/dicomweb";

interface Endpoint { id: string; name: string; active: boolean }

const PACS = "/facility/imaging/pacs-endpoints";
const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong");
const SELECT = "h-11 w-full rounded-md border border-input bg-background px-3 text-sm";

function Field({ id, label, ...props }: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} {...props} />
    </div>
  );
}

const values = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
};

/** Search a connected PACS and copy a study onto a patient's chart. */
export function PacsImport({ onImported }: { onImported: () => void }) {
  const [endpoints, setEndpoints] = useState<Endpoint[] | null>(null);
  const [endpointId, setEndpointId] = useState("");
  const [studies, setStudies] = useState<RemoteStudy[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadEndpoints = useCallback(async () => {
    try {
      const { endpoints: found } = await apiClient.get<{ endpoints: Endpoint[] }>(PACS);
      const active = found.filter((e) => e.active);
      setEndpoints(active);
      setEndpointId((current) => current || (active[0]?.id ?? ""));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }, []);
  useEffect(() => { void Promise.resolve().then(loadEndpoints); }, [loadEndpoints]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await task(); } catch (cause) { setError(messageOf(cause)); } finally { setBusy(false); }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    const { patientId, accession } = values(event);
    void run(async () => {
      const query = new URLSearchParams({ endpointId, ...(patientId ? { patientId } : {}), ...(accession ? { accession } : {}) });
      setStudies(null);
      setChosen(null);
      setStudies((await apiClient.get<{ studies: RemoteStudy[] }>(`${PACS}?${query}`)).studies);
    });
  }

  function importStudy(event: FormEvent<HTMLFormElement>) {
    const { caseNumber, dateOfBirth } = values(event);
    void run(async () => {
      try {
        await apiClient.post(`${PACS}/${endpointId}/import`, { studyInstanceUid: chosen, caseNumber, dateOfBirth, acknowledgeMismatch: mismatch !== null });
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 409 && cause.message.startsWith("Patient identity")) return setMismatch(cause.message);
        throw cause;
      }
      toast.success("Study imported");
      setChosen(null);
      setMismatch(null);
      onImported();
    });
  }

  function addEndpoint(event: FormEvent<HTMLFormElement>) {
    const { name, baseUrl, authSecretRef } = values(event);
    void run(async () => {
      await apiClient.post(PACS, { name, qidoBaseUrl: baseUrl, wadoBaseUrl: baseUrl, authSecretRef: authSecretRef || null });
      await loadEndpoints();
      toast.success("PACS connected");
    });
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">Import from PACS</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {endpoints === null && !error && <p role="status" className="text-sm text-muted-foreground">Loading connections…</p>}
        {endpoints?.length === 0 && <p className="text-sm text-muted-foreground">No PACS is connected yet.</p>}

        {endpoints && endpoints.length > 0 && (
          <form onSubmit={search} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
            <div className="space-y-1">
              <Label htmlFor="pacs-endpoint">PACS</Label>
              <select id="pacs-endpoint" className={SELECT} value={endpointId} onChange={(e) => { setEndpointId(e.target.value); setStudies(null); setChosen(null); }}>
                {endpoints.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <Field id="patientId" label="PACS patient ID" maxLength={64} />
            <Field id="accession" label="Or accession number" maxLength={64} />
            <Button type="submit" size="touch" disabled={busy}>Search</Button>
          </form>
        )}

        {studies?.length === 0 && <p role="status" className="text-sm text-muted-foreground">No studies matched.</p>}
        {studies && studies.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {studies.map((s) => (
              <li key={s.studyInstanceUid} className="space-y-3 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">
                    <span className="font-medium">{s.modality ?? "Study"}{s.description ? ` · ${s.description}` : ""}</span>
                    <span className="block text-xs text-muted-foreground">{[s.patientName?.replaceAll("^", " "), s.studyDate, s.accession].filter(Boolean).join(" · ")}</span>
                  </p>
                  <Button type="button" size="sm" variant="outline" disabled={busy} aria-expanded={chosen === s.studyInstanceUid}
                    onClick={() => { setChosen(s.studyInstanceUid); setMismatch(null); setError(""); }}>Choose</Button>
                </div>
                {chosen === s.studyInstanceUid && (
                  <form onSubmit={importStudy} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field id="caseNumber" label="Patient case number" required minLength={3} maxLength={64} onChange={() => setMismatch(null)} />
                      <Field id="dateOfBirth" label="Date of birth" type="date" required onChange={() => setMismatch(null)} />
                    </div>
                    {mismatch && (
                      <Alert variant="destructive">
                        <AlertDescription>{mismatch} Importing will mark the study for identity review.</AlertDescription>
                      </Alert>
                    )}
                    <Button type="submit" size="touch" disabled={busy}>{busy ? "Importing…" : mismatch ? "Import for review" : "Import study"}</Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}

        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Connect a PACS</summary>
          <form onSubmit={addEndpoint} className="mt-3 grid gap-3 sm:grid-cols-[1fr_2fr_1fr_auto] sm:items-end">
            <Field id="name" label="Name" required minLength={2} maxLength={120} />
            <Field id="baseUrl" label="DICOMweb address (https)" type="url" required placeholder="https://pacs.example.org/dicom-web" />
            <Field id="authSecretRef" label="Token variable name" placeholder="PACS_MAIN_TOKEN" />
            <Button type="submit" size="touch" variant="outline" disabled={busy}>Connect</Button>
          </form>
        </details>
      </CardContent>
    </Card>
  );
}
