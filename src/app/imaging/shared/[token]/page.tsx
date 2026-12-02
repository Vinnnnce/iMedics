"use client";

import { use, useEffect, useState } from "react";
import { DicomViewer, type ViewerInstance } from "@/components/imaging/dicom-viewer";

interface Shared { study: { modality: string; bodyPart: string | null; description: string | null; series: { instances: { id: string; mimeType: string; frames: number }[] }[] }; recipient: string; expiresAt: string }

/** Read-only viewer for an external specialist. No patient identifiers are shown; the link expires and can be revoked. */
export default function SharedStudyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<Shared | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/imaging/shared/${token}`).then(async (r) => (r.ok ? setData(await r.json()) : setError((await r.json().catch(() => ({}))).error ?? "This link is not valid")));
  }, [token]);
  if (error) return <p role="alert" className="p-8 text-center text-sm">{error}</p>;
  if (!data) return <p className="p-8 text-center text-sm">Loading…</p>;
  const instances: ViewerInstance[] = data.study.series.flatMap((s) => s.instances.map((i) => ({ id: i.id, url: `/api/imaging/shared/${token}/instances/${i.id}`, mimeType: i.mimeType, frames: i.frames })));
  return (
    <div className="mx-auto max-w-4xl space-y-3 p-4">
      <h1 className="text-lg font-semibold">{data.study.modality}{data.study.bodyPart ? ` · ${data.study.bodyPart}` : ""} {data.study.description ? `— ${data.study.description}` : ""}</h1>
      <p className="text-xs text-muted-foreground">Shared with {data.recipient}. This link expires {new Date(data.expiresAt).toLocaleString()}. Access is logged.</p>
      <DicomViewer instances={instances} />
    </div>
  );
}
