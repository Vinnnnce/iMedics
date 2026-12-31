"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

export function RevokeButton({ grantId, appName }: { grantId: string; appName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const revoke = async () => {
    setBusy(true);
    setError("");
    try {
      await apiClient.post(`/fhir/oauth/grants/${grantId}/revoke`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove access");
      setBusy(false);
    }
  };

  return (
    <div>
      <Button variant="outline" size="sm" disabled={busy} onClick={revoke} aria-label={`Remove access for ${appName}`}>
        {busy ? "Removing…" : "Remove access"}
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
