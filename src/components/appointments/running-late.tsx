"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { apiClient } from "@/lib/api-client";
import { DELAY_OPTIONS } from "@/lib/appointment-delay";

/** One tap for the doctor to tell the patient to expect a short wait. */
export function RunningLate({ appointmentId }: { appointmentId: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const report = async (minutes: number) => {
    setBusy(true);
    setMessage("");
    try {
      await apiClient.post(`/appointments/${appointmentId}/delay`, { minutes });
      setMessage(`Patient told: about ${minutes} minutes late.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="rounded-lg" disabled={busy}>
            <Clock aria-hidden="true" />Running late
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {DELAY_OPTIONS.map((minutes) => (
            <DropdownMenuItem key={minutes} onSelect={() => void report(minutes)}>About {minutes} minutes</DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <p role="status" className="max-w-56 text-xs text-muted-foreground empty:hidden">{message}</p>
    </div>
  );
}
