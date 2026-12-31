"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client";
import { DicomViewer, type ViewerInstance } from "./dicom-viewer";

interface Data { study: { title: string; modality: string; warnings: string[] }; instances: ViewerInstance[] }

export function StudyView({ studyId, backHref }: { studyId: string; backHref: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<Data>(`/consultation-imaging/${studyId}`)
      .then((loaded) => { if (!cancelled) setData(loaded); })
      .catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load this scan"); });
    return () => { cancelled = true; };
  }, [studyId]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="min-w-0 break-words text-xl font-semibold tracking-tight">{data?.study.title ?? "Scan"}</h1>
        <Link href={backHref} className={buttonVariants({ variant: "ghost", size: "touch" })}>Back to scans</Link>
      </div>
      <Alert><AlertDescription>For reference during a consultation. This viewer is not a certified diagnostic workstation.</AlertDescription></Alert>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!data && !error && <div role="status" aria-label="Loading scan"><Skeleton className="h-96" /></div>}
      {data && <DicomViewer instances={data.instances} reviewWarning={data.study.warnings.join(". ") || null} />}
    </div>
  );
}
