"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";

interface Vital {
  id: string;
  type: string;
  value: string;
  unit: string;
  recordedAt: string;
  source: string;
}

const TYPES = [
  ["BLOOD_PRESSURE", "Blood pressure", "mmHg"],
  ["PULSE", "Pulse", "bpm"],
  ["TEMPERATURE", "Temperature", "°C"],
  ["OXYGEN_SATURATION", "Oxygen saturation", "%"],
  ["WEIGHT", "Weight", "kg"],
  ["BLOOD_GLUCOSE", "Blood glucose", "mg/dL"],
] as const;

export function PatientVitals() {
  const [vitals, setVitals] = useState<Vital[]>([]);
  const [type, setType] = useState<(typeof TYPES)[number][0]>("BLOOD_PRESSURE");
  const [value, setValue] = useState("");
  const [recordedAt, setRecordedAt] = useState(new Date().toISOString().slice(0, 16));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const data = await apiClient.get<{ vitals: Vital[] }>("/patient/vitals");
      setVitals(data.vitals);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load vitals");
    }
  };

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void load();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const submit = async () => {
    if (!value.trim()) return;
    setBusy(true);
    setError("");
    try {
      const unit = TYPES.find((item) => item[0] === type)?.[2] ?? "";
      await apiClient.post("/patient/vitals", { type, value: value.trim(), unit, recordedAt: new Date(recordedAt).toISOString(), source: "PATIENT_ENTERED" });
      setValue("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not record the reading");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">My vitals</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Record patient-entered readings. These values are informational and are not automatically clinically interpreted.
        </p>
      </div>
      <Card className="rounded-3xl">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="vital-type">Measurement</Label>
            <select id="vital-type" value={type} onChange={(event) => setType(event.target.value as typeof type)} className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm">
              {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="vital-value">Value</Label>
            <Input id="vital-value" value={value} onChange={(event) => setValue(event.target.value)} placeholder={TYPES.find((item) => item[0] === type)?.[2]} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vital-time">Recorded at</Label>
            <Input id="vital-time" type="datetime-local" value={recordedAt} max={new Date().toISOString().slice(0, 16)} onChange={(event) => setRecordedAt(event.target.value)} />
          </div>
          <Button className="rounded-lg" disabled={busy || !value.trim()} onClick={() => void submit()}>{busy ? "Saving…" : "Add reading"}</Button>
        </CardContent>
      </Card>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="space-y-2">
        {vitals.length === 0 && <p className="rounded-3xl border border-dashed p-5 text-sm text-muted-foreground">No readings recorded yet.</p>}
        {vitals.map((vital) => (
          <Card key={vital.id} className="rounded-xl">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div>
                <p className="text-sm font-semibold">{TYPES.find(([item]) => item === vital.type)?.[1] ?? vital.type}</p>
                <p className="text-xs text-muted-foreground">{new Date(vital.recordedAt).toLocaleString()}</p>
              </div>
              <div className="text-right">
                <p className="font-medium">{vital.value} {vital.unit}</p>
                <p className="text-xs text-muted-foreground">Patient-entered</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
