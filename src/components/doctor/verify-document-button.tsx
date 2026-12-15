"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

/** A clinician confirms they have reviewed a patient-supplied file. This cannot be undone. */
export function VerifyDocumentButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button" size="sm" variant="outline" className="rounded-lg" disabled={busy}
      onClick={async () => {
        setBusy(true);
        try { await apiClient.post(`/patient/documents/${id}/verify`); toast.success("Marked as verified."); router.refresh(); }
        catch (error) { toast.error(error instanceof Error ? error.message : "Could not verify the file"); }
        finally { setBusy(false); }
      }}
    >
      {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} Mark as verified
    </Button>
  );
}
