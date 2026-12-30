"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { ConsentPanel } from "./consent-panel";
import { CallStage } from "./call-stage";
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
    <div className="mx-auto w-full max-w-4xl space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Consultation call</h1>
      <CallStage {...call} error={error ?? endError} onJoin={join} waitingFor={isDoctor ? "your patient" : "your doctor"}>
        {inCall && isDoctor && <Button type="button" variant="destructive" disabled={ending} onClick={endForEveryone}>End for everyone</Button>}
        <Link href={isDoctor ? "/doctor/chat" : "/patient/consult"} target="_blank" className={buttonVariants({ variant: "outline" })}>Open chat</Link>
        <Link href={backHref} className={buttonVariants({ variant: "ghost" })}>Back</Link>
      </CallStage>
      {!inCall && <DeviceCheck />}
      <ConsentPanel appointmentId={appointmentId} isDoctor={isDoctor} inCall={inCall} />
      <GuestPanel appointmentId={appointmentId} isDoctor={isDoctor} />
    </div>
  );
}
