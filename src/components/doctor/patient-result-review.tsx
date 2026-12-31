"use client";

import { useState } from "react";
import { FileText, Plus, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { formatDate } from "@/lib/format";

export interface PendingResult {
  id: string;
  panelType: string;
  testDate: string;
  labName: string | null;
  aiConsentAt?: string | null;
  patient: { id: string; firstName: string; lastName: string; caseNumber: string };
  values: { id: string; name: string; value: string; unit: string | null; refLow: number | null; refHigh: number | null }[];
  files: { id: string; fileName: string; mimeType?: string }[];
  openRequests?: { id: string; label: string }[];
}

interface Row { key: string; name: string; value: string; unit: string; refLow: string; refHigh: string; uncertain: boolean }
type Extracted = { patientName?: string; values: { name: string; value: string; unit?: string; refLow?: string; refHigh?: string; uncertain: boolean }[] };

const FIELDS = [
  { field: "name", label: "Test" },
  { field: "value", label: "Result" },
  { field: "unit", label: "Unit" },
  { field: "refLow", label: "Low" },
  { field: "refHigh", label: "High" },
] as const;

const newRow = (values: Partial<Row> = {}): Row => ({ key: crypto.randomUUID(), name: "", value: "", unit: "", refLow: "", refHigh: "", uncertain: false, ...values });

/** The original report beside its values, so the clinician confirms them before they enter the record. */
export function PatientResultReview({ result, onVerified }: { result: PendingResult; onVerified: (id: string) => void }) {
  const base = `/doctor/patient-lab-results/${result.id}`;
  const patientName = `${result.patient.firstName} ${result.patient.lastName}`;
  const [rows, setRows] = useState<Row[]>(() => result.values.map((v) => newRow({ name: v.name, value: v.value, unit: v.unit ?? "", refLow: v.refLow?.toString() ?? "", refHigh: v.refHigh?.toString() ?? "" })));
  const [preview, setPreview] = useState<{ url: string; isImage: boolean; name: string } | null>(null);
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState<"view" | "read" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [printedName, setPrintedName] = useState("");

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    setBusy(kind);
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  const view = (file: PendingResult["files"][number]) => run("view", async () => {
    const { url } = await apiClient.get<{ url: string }>(`${base}/files/${file.id}`);
    setPreview({ url, isImage: Boolean(file.mimeType?.startsWith("image/")), name: file.fileName });
  });

  const read = (fileId: string) => run("read", async () => {
    const { report } = await apiClient.post<{ report: Extracted }>(`${base}/extract`, { fileId });
    if (report.values.length === 0) throw new Error("No test values were found in this file");
    setRows(report.values.map((v) => newRow({ ...v, unit: v.unit ?? "", refLow: v.refLow ?? "", refHigh: v.refHigh ?? "" })));
    setPrintedName(report.patientName ?? "");
  });

  const filled = rows.filter((row) => row.name.trim() && row.value.trim());
  const incomplete = filled.length !== rows.length;

  const verify = () => run("verify", async () => {
    await apiClient.post(`${base}/verify`, {
      // A report with no values to change keeps the request small.
      ...(filled.length ? { values: filled.map((r) => ({ name: r.name, value: r.value, unit: r.unit || undefined, refLow: r.refLow || undefined, refHigh: r.refHigh || undefined })) } : {}),
      investigationItemId: requestId || undefined,
    });
    onVerified(result.id);
  });

  const edit = (key: string, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch, uncertain: false } : row)));

  return (
    <Card className="@container shadow-none">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="min-w-0 break-words">{result.panelType}</span>
          <Badge variant="outline">Awaiting verification</Badge>
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {patientName} · {result.patient.caseNumber} · {formatDate(result.testDate)}{result.labName ? ` · ${result.labName}` : ""}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {result.files.map((file) => (
          <div key={file.id} className="flex flex-wrap items-center gap-2">
            <Button type="button" size="touch" variant="outline" disabled={busy !== null} onClick={() => view(file)}>
              <FileText aria-hidden="true" /><span className="max-w-48 truncate">View {file.fileName}</span>
            </Button>
            {result.aiConsentAt && (
              <Button type="button" size="touch" variant="secondary" disabled={busy !== null} onClick={() => read(file.id)}>
                <Sparkles aria-hidden="true" />{busy === "read" ? "Reading…" : "Read with AI"}
              </Button>
            )}
          </div>
        ))}
        {result.files.length > 0 && !result.aiConsentAt && <p className="text-sm text-muted-foreground">The patient did not allow AI to read this report.</p>}

        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        {printedName && (
          <Alert>
            <AlertDescription>Name printed on the report: <strong>{printedName}</strong>. Confirm it is {patientName} before verifying.</AlertDescription>
          </Alert>
        )}

        <div className={preview ? "grid items-start gap-4 @3xl:grid-cols-2" : ""}>
          {preview && (preview.isImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
            <img src={preview.url} alt={`Original report: ${preview.name}`} className="h-128 w-full rounded-lg border border-border object-contain" />
          ) : (
            <iframe src={preview.url} title={`Original report: ${preview.name}`} className="h-128 w-full rounded-lg border border-border" />
          ))}

          <fieldset className="@container min-w-0 space-y-3" disabled={busy === "verify" || busy === "read"}>
            <legend className="sr-only">Test values</legend>
            {rows.length === 0 && <p className="text-sm text-muted-foreground">No values yet. Read the file with AI or add them yourself.</p>}
            {rows.map((row, index) => (
              <div key={row.key} className="grid grid-cols-2 items-end gap-2 rounded-lg border border-border p-2 @lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
                {FIELDS.map(({ field, label }) => (
                  <div key={field} className="space-y-1">
                    <Label htmlFor={`${row.key}-${field}`} className="text-xs">{label}</Label>
                    <Input id={`${row.key}-${field}`} value={row[field]} onChange={(event) => edit(row.key, { [field]: event.target.value })} />
                  </div>
                ))}
                <Button type="button" size="touch" variant="ghost" aria-label={`Remove row ${index + 1}`} onClick={() => setRows((c) => c.filter((r) => r.key !== row.key))}>
                  <Trash2 aria-hidden="true" />
                </Button>
                {row.uncertain && (
                  <p className="col-span-full flex items-center gap-1 text-xs text-warning">
                    <TriangleAlert aria-hidden="true" className="size-3.5" />AI was unsure. Check this row against the original.
                  </p>
                )}
              </div>
            ))}
            <Button type="button" size="touch" variant="outline" onClick={() => setRows((c) => [...c, newRow()])}>
              <Plus aria-hidden="true" />Add value
            </Button>
          </fieldset>
        </div>

        {(result.openRequests?.length ?? 0) > 0 && (
          <div className="space-y-1">
            <Label htmlFor={`${result.id}-request`}>Which request does this answer?</Label>
            <select id={`${result.id}-request`} value={requestId} onChange={(e) => setRequestId(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm">
              <option value="">Not linked to a request</option>
              {result.openRequests!.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </div>
        )}

        <Button type="button" size="touch" disabled={busy !== null || incomplete || (filled.length === 0 && result.values.length === 0)} onClick={verify}>
          {busy === "verify" ? "Verifying…" : "Verify report"}
        </Button>
      </CardContent>
    </Card>
  );
}
