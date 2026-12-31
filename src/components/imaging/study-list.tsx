"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { StudyUpload } from "./study-upload";

interface Data {
  patients: { id: string; name: string }[];
  studies: { id: string; title: string; modality: string; createdAt: string; patientName: string; warnings: string[]; _count: { images: number } }[];
}

export function StudyList({ isDoctor, basePath }: { isDoctor: boolean; basePath: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(
    () => apiClient.get<Data>("/consultation-imaging").then(setData).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load scans")),
    [],
  );
  useEffect(() => void load(), [load]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Scans</h1>
      <StudyUpload patients={isDoctor ? (data?.patients ?? []) : null} onUploaded={load} />
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!data && !error && <div role="status" aria-label="Loading scans"><Skeleton className="h-24" /></div>}
      {data?.studies.length === 0 && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No scans yet. Upload one above.</p>}
      <ul className="space-y-2">
        {data?.studies.map((study) => (
          <li key={study.id}>
            <Link href={`${basePath}/${study.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              <span className="min-w-0 break-words text-sm font-medium">{study.title}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {isDoctor && `${study.patientName} · `}{study.modality} · {study._count.images} images · {formatDate(study.createdAt)}
                {study.warnings.length > 0 && <Badge variant="outline">Check identity</Badge>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
