"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient } from "@/lib/api-client";
import { formatDate } from "@/lib/format";

type LabValue = {
  id: string;
  name: string;
  value: string;
  unit: string | null;
  refLow: number | null;
  refHigh: number | null;
  flag: string | null;
};

type PendingResult = {
  id: string;
  panelType: string;
  testDate: string;
  labName: string | null;
  patient: { id: string; firstName: string; lastName: string; caseNumber: string };
  values: LabValue[];
  files: { id: string; fileName: string }[];
};

export function PatientLabVerification() {
  const [results, setResults] = useState<PendingResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<{ results: PendingResult[] }>("/doctor/patient-lab-results")
      .then((data) => {
        if (!cancelled) setResults(data.results);
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load patient-submitted results");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const verify = async (id: string) => {
    setBusyId(id);
    setError("");
    try {
      await apiClient.post(`/doctor/patient-lab-results/${id}/verify`, {});
      setResults((current) => current.filter((result) => result.id !== id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not verify the laboratory result");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <p className="text-sm text-muted-foreground">Loading patient-submitted laboratory reports…</p>;

  return (
    <section className="space-y-3" aria-labelledby="patient-lab-review-heading">
      <h2 id="patient-lab-review-heading" className="text-sm font-semibold">Patient-submitted laboratory reports</h2>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {results.length === 0 && <p className="text-sm text-muted-foreground">No patient-submitted laboratory reports awaiting verification.</p>}
      {results.map((result) => (
        <Card key={result.id} className="beeline-card">
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span>{result.panelType}</span>
              <Badge variant="outline" className="rounded-lg">Awaiting verification</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              {result.patient.firstName} {result.patient.lastName} · {result.patient.caseNumber}
              {` · ${formatDate(result.testDate)}`}
              {result.labName ? ` · ${result.labName}` : ""}
            </p>
            <div className="grid gap-1 text-sm sm:grid-cols-2">
              {result.values.map((value) => (
                <div key={value.id} className="rounded-lg border p-2">
                  <span className="font-medium">{value.name}</span>: {value.value}{value.unit ? ` ${value.unit}` : ""}
                  {value.refLow !== null && value.refHigh !== null && (
                    <span className="block text-xs text-muted-foreground">Source range: {value.refLow} – {value.refHigh}</span>
                  )}
                </div>
              ))}
            </div>
            {result.files.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {result.files.length} original report file{result.files.length === 1 ? "" : "s"} attached
              </p>
            )}
            <Button
              type="button"
              size="sm"
              className="rounded-lg"
              disabled={busyId === result.id}
              onClick={() => void verify(result.id)}
            >
              {busyId === result.id ? "Verifying…" : "Verify report"}
            </Button>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
