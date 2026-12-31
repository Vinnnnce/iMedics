"use client";

import { AuthenticityCheckbox } from "@/components/shared/authenticity-checkbox";
import { preparePhoto } from "@/lib/prepare-photo";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { ALLOWED_DOCUMENT_MIME_TYPES, MAX_DOCUMENT_BYTES } from "@/lib/documents/shared";

export function DiagnosticReportUpload() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<"DIAGNOSTIC_REPORT" | "IMAGING_REPORT">("DIAGNOSTIC_REPORT");
  const [title, setTitle] = useState("");
  const [issuingFacility, setIssuingFacility] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [attested, setAttested] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    const picked = fileRef.current?.files?.[0];
    if (!picked) {
      setError("Choose the diagnostic report or imaging file.");
      return;
    }
    const file = await preparePhoto(picked);
    if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(file.type as never)) {
      setError("Only PDF, JPEG, PNG or WebP files are supported.");
      return;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      setError("Files are limited to 20 MB.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const created = await apiClient.post<{ document: { id: string }; uploadUrl: string }>("/patient/documents", {
        title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
        category,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        issuingFacility: issuingFacility.trim() || undefined,
        issuedOn: issuedOn || undefined,
        attested,
      });
      const uploaded = await fetch(created.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploaded.ok) throw new Error("The original report could not be uploaded.");
      await apiClient.post(`/patient/documents/${created.document.id}`, {});
      router.push("/patient/diagnostics");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not upload the diagnostic report");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="rounded-3xl border-border/80 shadow-none">
      <CardHeader>
        <CardTitle className="text-base">Report details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="diagnostic-category">Document type</Label>
            <select
              id="diagnostic-category"
              value={category}
              onChange={(event) => setCategory(event.target.value as "DIAGNOSTIC_REPORT" | "IMAGING_REPORT")}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="DIAGNOSTIC_REPORT">Diagnostic report</option>
              <option value="IMAGING_REPORT">Imaging report</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="diagnostic-title">Report title</Label>
            <Input id="diagnostic-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} placeholder="Chest X-ray report" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="diagnostic-facility">Diagnostic centre</Label>
            <Input id="diagnostic-facility" value={issuingFacility} onChange={(event) => setIssuingFacility(event.target.value)} maxLength={200} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="diagnostic-date">Report date</Label>
            <Input id="diagnostic-date" type="date" value={issuedOn} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setIssuedOn(event.target.value)} />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="diagnostic-file">Original report or image</Label>
          <Input id="diagnostic-file" ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" />
          <p className="text-xs text-muted-foreground">
            PDF or standard image, up to 20 MB. AI interpretation is not performed on uploaded images.
          </p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AuthenticityCheckbox checked={attested} onChange={setAttested} />
        <Button type="button" className="w-full rounded-full" disabled={busy || !attested} onClick={submit}>
          <Upload className="mr-1 h-4 w-4" /> {busy ? "Uploading…" : "Upload diagnostic document"}
        </Button>
      </CardContent>
    </Card>
  );
}
