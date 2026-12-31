"use client";

import { AuthenticityCheckbox } from "@/components/shared/authenticity-checkbox";
import { preparePhoto } from "@/lib/prepare-photo";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, ApiError } from "@/lib/api-client";

type ValueRow = {
  name: string;
  value: string;
  unit: string;
  refLow: string;
  refHigh: string;
};

interface AnalysisCategory {
  key: string;
  name: string;
  itemCount: number;
}

const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";

export function LabResultUpload() {
  const router = useRouter();
  const [panelType, setPanelType] = useState("");
  const [analysisCategories, setAnalysisCategories] = useState<AnalysisCategory[]>([]);
  const [analysisCategoryKey, setAnalysisCategoryKey] = useState("");
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [testDate, setTestDate] = useState(new Date().toISOString().slice(0, 10));
  const [labName, setLabName] = useState("");
  const [rows, setRows] = useState<ValueRow[]>([
    { name: "", value: "", unit: "", refLow: "", refHigh: "" },
  ]);
  const [files, setFiles] = useState<File[]>([]);
  const [allowAiReading, setAllowAiReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attested, setAttested] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(
      apiClient.get<{ categories: AnalysisCategory[] }>("/investigations/categories?domain=LABORATORY"),
    )
      .then((data) => {
        const loadedCategories = Array.isArray(data?.categories) ? data.categories : [];
        if (cancelled) return;
        setAnalysisCategories(loadedCategories);
        if (loadedCategories.length === 0) {
          setCategoriesError("No laboratory analysis categories are available yet.");
        }
      })
      .catch(() => {
        if (!cancelled) setCategoriesError("Could not load Laboratory Analysis categories. Please refresh and try again.");
      })
      .finally(() => {
        if (!cancelled) setCategoriesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateRow = (index: number, patch: Partial<ValueRow>) => {
    setRows((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  };

  const submit = async () => {
    const filled = rows.filter((row) => row.name.trim() && row.value.trim());
    if (filled.length === 0 && !(allowAiReading && files.length > 0)) {
      setError("Enter at least one test result, or attach your report and allow AI to read it.");
      return;
    }
    if (!panelType.trim() || !analysisCategoryKey) {
      setError("Enter a report name and choose a Laboratory Analysis category.");
      return;
    }
    const ready = await Promise.all(files.map(preparePhoto));
    const unsupported = ready.find((file) => !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type));
    if (unsupported) {
      setError("Only PDF, JPEG, PNG or WebP files are supported.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await apiClient.post<{ labResultId: string }>("/patient/lab-results", {
        panelType,
        analysisCategoryKey,
        testDate,
        attested,
        labName: labName || undefined,
        allowAiReading: allowAiReading && files.length > 0,
        values: filled.map((row) => ({
          name: row.name,
          value: row.value,
          unit: row.unit || undefined,
          refLow: row.refLow || undefined,
          refHigh: row.refHigh || undefined,
        })),
      });

      for (const file of ready.slice(0, 10)) {
        const upload = await apiClient.post<{ key: string; uploadUrl: string }>(
          `/patient/lab-results/${result.labResultId}/files`,
          { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
        );
        const response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!response.ok) throw new Error(`Could not upload ${file.name}`);
        await apiClient.post(`/patient/lab-results/${result.labResultId}/files/confirm`, {
          key: upload.key,
          fileName: file.name,
          mimeType: file.type,
        });
      }

      router.push("/patient/results");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : caught instanceof Error ? caught.message : "Could not save the laboratory report");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="rounded-3xl border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Report details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="lab-panel">Report or panel name</Label>
            <Input id="lab-panel" value={panelType} onChange={(event) => setPanelType(event.target.value)} placeholder="Full blood count" maxLength={100} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lab-analysis-category">Laboratory Analysis category</Label>
            <select
              id="lab-analysis-category"
              value={analysisCategoryKey}
              onChange={(event) => setAnalysisCategoryKey(event.target.value)}
              className={field}
              disabled={categoriesLoading || analysisCategories.length === 0}
              required
            >
              <option value="">Choose a category</option>
              {analysisCategories.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
            </select>
            {categoriesLoading && <p className="text-xs text-muted-foreground">Loading categories…</p>}
            {categoriesError && <p role="alert" className="text-xs text-destructive">{categoriesError}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="lab-name">Laboratory name</Label>
            <Input id="lab-name" value={labName} onChange={(event) => setLabName(event.target.value)} placeholder="Source laboratory" maxLength={200} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lab-date">Test date</Label>
            <Input id="lab-date" type="date" value={testDate} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setTestDate(event.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Test values</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {rows.map((row, index) => (
            <div key={index} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.5fr_1fr_1fr_0.8fr_0.8fr_auto]">
              <Input aria-label="Test name" placeholder="Test name" value={row.name} onChange={(event) => updateRow(index, { name: event.target.value })} maxLength={200} />
              <Input aria-label="Result" placeholder="Result" value={row.value} onChange={(event) => updateRow(index, { value: event.target.value })} maxLength={100} />
              <Input aria-label="Unit" placeholder="Unit" value={row.unit} onChange={(event) => updateRow(index, { unit: event.target.value })} maxLength={50} />
              <Input aria-label="Reference low" placeholder="Ref low" value={row.refLow} onChange={(event) => updateRow(index, { refLow: event.target.value })} maxLength={50} />
              <Input aria-label="Reference high" placeholder="Ref high" value={row.refHigh} onChange={(event) => updateRow(index, { refHigh: event.target.value })} maxLength={50} />
              <Button type="button" variant="outline" size="sm" className="rounded-lg" aria-label="Remove test row" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => setRows((current) => [...current, { name: "", value: "", unit: "", refLow: "", refHigh: "" }])}>
            <Plus className="mr-1 h-4 w-4" /> Add test
          </Button>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Source report</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="lab-source-files">Original report files</Label>
          <Input
            id="lab-source-files"
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 10))}
          />
          <p className="text-xs text-muted-foreground">
            PDF, JPEG, PNG or WebP. The original remains available. Uploaded values remain unverified until a clinician reviews them.
          </p>
          <label className="flex min-h-11 items-start gap-2 pt-1 text-sm">
            <Checkbox className="mt-0.5" checked={allowAiReading} onChange={(event) => setAllowAiReading(event.target.checked)} />
            <span>Let AI (Google) read my report so I do not have to type the values. My doctor checks them before they count.</span>
          </label>
        </CardContent>
      </Card>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <AuthenticityCheckbox checked={attested} onChange={setAttested} />
        <Button type="button" className="w-full rounded-full" disabled={busy || !attested} onClick={submit}>
        <Upload className="mr-1 h-4 w-4" /> {busy ? "Saving…" : "Upload laboratory report"}
      </Button>
    </div>
  );
}
