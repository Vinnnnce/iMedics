"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

export function PrescriptionRefillButton({ prescriptionId, disabled }: { prescriptionId: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const request = async () => {
    setBusy(true);
    setError("");
    try {
      await apiClient.post(`/patient/prescriptions/${prescriptionId}/refill`, {});
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not request a refill");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1 print:hidden">
      <Button type="button" variant="outline" size="sm" className="rounded-lg" disabled={busy || disabled} onClick={() => void request()}>
        {busy ? "Requesting…" : "Request refill"}
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
