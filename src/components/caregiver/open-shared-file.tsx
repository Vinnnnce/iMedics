"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Opens a shared image or report. The server re-checks the grant and returns a short-lived link. */
export function OpenSharedFile({ patientId, mediaId }: { patientId: string; mediaId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="text-right">
      <Button
        size="sm" variant="outline" className="rounded-lg" disabled={busy}
        onClick={async () => {
          setBusy(true); setError(null);
          try {
            const res = await fetch(`/api/caregiver/patients/${patientId}/media/${mediaId}`);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? "This file is no longer available to you");
            window.location.href = data.url;
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not open the file");
          } finally {
            setBusy(false);
          }
        }}
      >
        Open
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
