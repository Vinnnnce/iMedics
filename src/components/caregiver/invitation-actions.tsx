"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

export function InvitationActions({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"ACCEPT" | "DECLINE" | null>(null);

  const answer = async (decision: "ACCEPT" | "DECLINE") => {
    setBusy(decision);
    try {
      await apiClient.post(`/caregiver/invitations/${id}`, { decision });
      toast.success(decision === "ACCEPT" ? "You now have access to what they chose to share." : "Invitation declined.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not answer the invitation");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex gap-2">
      <Button type="button" size="sm" className="rounded-lg" disabled={busy !== null} onClick={() => answer("ACCEPT")}>
        {busy === "ACCEPT" && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} Accept
      </Button>
      <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={busy !== null} onClick={() => answer("DECLINE")}>
        {busy === "DECLINE" && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />} Decline
      </Button>
    </div>
  );
}
