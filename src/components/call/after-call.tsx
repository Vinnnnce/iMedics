"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

const PATIENT_LINKS = [
  { href: "/patient/prescriptions", label: "Prescriptions" },
  { href: "/patient/results", label: "Test results" },
  { href: "/patient/appointments", label: "Rate or book a follow-up" },
] as const;

/** What to do once the call is over, so nobody is left on an empty screen. */
export function AfterCall({ appointmentId, isDoctor }: { appointmentId: string; isDoctor: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  const complete = async () => {
    setState("busy");
    setError("");
    try {
      await apiClient.patch(`/appointments/${appointmentId}`, { status: "COMPLETED" });
      setState("done");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the visit");
      setState("idle");
    }
  };

  return (
    <section aria-label="What happens next" className="space-y-3 rounded-2xl border border-border p-4">
      <h2 className="text-base font-semibold">What happens next</h2>
      {isDoctor ? (
        <>
          <p className="text-sm text-muted-foreground">Finish your notes and any prescription, then mark the visit completed. Your patient can rate it after that.</p>
          {state === "done" ? (
            <p role="status" className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 aria-hidden="true" className="size-4 text-success" />Visit completed</p>
          ) : (
            <Button type="button" size="touch" disabled={state === "busy"} onClick={complete}>
              {state === "busy" ? "Saving…" : "Mark visit completed"}
            </Button>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Your doctor will finish the notes. You will be told when the visit is completed, and can rate it then.</p>
          <div className="flex flex-wrap gap-2">
            {PATIENT_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={buttonVariants({ variant: "outline", size: "touch" })}>{link.label}</Link>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
