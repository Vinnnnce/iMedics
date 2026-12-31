"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { apiClient } from "@/lib/api-client";
import { DICOM_MIME, MAX_STUDY_FILE_BYTES, MAX_STUDY_FILES } from "@/lib/imaging/study-limits";

/** Uploads one study straight to storage, a file at a time, then registers it. */
export function StudyUpload({ patients, onUploaded }: { patients: { id: string; name: string }[] | null; onUploaded: () => void }) {
  const [patientId, setPatientId] = useState("");
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sent, setSent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const busy = sent !== null;
  const tooMany = files.length > MAX_STUDY_FILES;
  const tooBig = files.some((f) => f.size > MAX_STUDY_FILE_BYTES);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setSent(0);
    try {
      const target = patients ? patientId : undefined;
      const keys: string[] = [];
      for (const file of files) {
        const { key, uploadUrl } = await apiClient.post<{ key: string; uploadUrl: string }>("/consultation-imaging/upload-url", { patientId: target, sizeBytes: file.size });
        const response = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": DICOM_MIME }, body: file });
        if (!response.ok) throw new Error(`Could not upload ${file.name}`);
        keys.push(key);
        setSent(keys.length);
      }
      await apiClient.post("/consultation-imaging", { patientId: target, title, keys });
      toast.success("Study uploaded");
      form.reset();
      setTitle("");
      setFiles([]);
      onUploaded();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload the study");
    } finally {
      setSent(null);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="text-sm font-semibold">Upload a scan (DICOM)</h2>
      {patients && (
        <div className="space-y-1">
          <Label htmlFor="study-patient">Patient</Label>
          <select id="study-patient" required value={patientId} onChange={(e) => setPatientId(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm">
            <option value="">Choose a patient</option>
            {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="study-title">What is this scan?</Label>
        <Input id="study-title" required minLength={2} maxLength={160} placeholder="Chest X-ray, January" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="study-files">Image files from the scan</Label>
        <Input id="study-files" type="file" multiple required accept=".dcm,application/dicom" aria-describedby="study-help" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
        <p id="study-help" className="text-xs text-muted-foreground">One study at a time, up to {MAX_STUDY_FILES} files of 100 MB each. Ask the imaging centre for the DICOM files, not a photo.</p>
      </div>
      {(tooMany || tooBig) && <p role="alert" className="text-sm text-destructive">{tooMany ? `Choose no more than ${MAX_STUDY_FILES} files.` : "One of these files is over 100 MB."}</p>}
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {busy && (
        <div role="status" className="space-y-1">
          <Progress value={(sent / files.length) * 100} />
          <p className="text-xs text-muted-foreground">{sent < files.length ? `Uploading ${sent + 1} of ${files.length}…` : "Checking the images…"}</p>
        </div>
      )}
      <Button type="submit" size="touch" disabled={busy || files.length === 0 || tooMany || tooBig}><Upload aria-hidden="true" />{busy ? "Uploading…" : "Upload scan"}</Button>
    </form>
  );
}
