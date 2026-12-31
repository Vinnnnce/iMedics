"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PatientResultReview, type PendingResult } from "@/components/doctor/patient-result-review";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client";

export function PatientLabVerification() {
  const [results, setResults] = useState<PendingResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<{ results: PendingResult[] }>("/doctor/patient-lab-results")
      .then((data) => { if (!cancelled) setResults(data.results); })
      .catch((caught) => { if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load patient-submitted results"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const onVerified = (id: string) => {
    setResults((current) => current.filter((result) => result.id !== id));
    toast.success("Report verified. The patient has been told.");
  };

  return (
    <section className="space-y-3" aria-labelledby="patient-lab-review-heading">
      <h2 id="patient-lab-review-heading" className="text-sm font-semibold">Patient-submitted laboratory reports</h2>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {loading && (
        <div role="status" aria-label="Loading patient reports">
          <Skeleton className="h-40" />
        </div>
      )}
      {!loading && !error && results.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No patient reports are waiting for you.</p>
      )}
      {results.map((result) => <PatientResultReview key={result.id} result={result} onVerified={onVerified} />)}
    </section>
  );
}
