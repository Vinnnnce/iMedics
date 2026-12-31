"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { RunningLate } from "@/components/appointments/running-late";
import { ConsentPanel } from "./consent-panel";
import { UrgentCareNotice } from "@/components/shared/urgent-care-notice";
import { CallStage } from "./call-stage";
import { AfterCall } from "./after-call";
import { DeviceCheck } from "./device-check";
import { GuestPanel } from "./guest-panel";
import { useVideoCall } from "./use-video-call";

export function CallRoom({ appointmentId, isDoctor, backHref }: { appointmentId: string; isDoctor: boolean; backHref: string }) {
  const getCredentials = useCallback(() => apiClient.post<{ token: string; roomName: string }>(`/appointments/${appointmentId}/call/token`), [appointmentId]);
  const { join, error, ...call } = useVideoCall(getCredentials);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const inCall = call.state === "connected" || call.state === "reconnecting";

  async function endForEveryone() {
    setEnding(true);
    setEndError(null);
    try {
      await apiClient.post(`/appointments/${appointmentId}/call/end`);
      call.leave();
    } catch (cause) {
      setEndError(cause instanceof Error ? cause.message : "Could not end the call");
    } finally {
      setEnding(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">Consultation call</h1>
        <div className="flex gap-2">
          <Link href={isDoctor ? "/doctor/chat" : "/patient/consult"} target="_blank" className={buttonVariants({ variant: "outline", size: "touch" })}>
            <MessageSquare aria-hidden="true" />Chat<span className="sr-only"> (opens in a new tab)</span>
          </Link>
          {isDoctor && !inCall && <RunningLate appointmentId={appointmentId} />}
          <Link href={backHref} className={buttonVariants({ variant: "ghost", size: "touch" })}>Back</Link>
        </div>
      </header>

      {!isDoctor && !inCall && <UrgentCareNotice />}

      <div className="@container">
        <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-3">
            <CallStage {...call} error={error ?? endError} onJoin={join} waitingFor={isDoctor ? "your patient" : "your doctor"}>
              {inCall && isDoctor && <Button type="button" size="touch" variant="destructive" disabled={ending} onClick={endForEveryone}>End for everyone</Button>}
            </CallStage>
            {call.state === "left" && <AfterCall appointmentId={appointmentId} isDoctor={isDoctor} />}
            {!inCall && <DeviceCheck />}
          </div>
          <aside aria-label="Call options" className="space-y-4">
            <ConsentPanel appointmentId={appointmentId} isDoctor={isDoctor} inCall={inCall} />
            <GuestPanel appointmentId={appointmentId} isDoctor={isDoctor} />
          </aside>
        </div>
      </div>
    </div>
  );
}
