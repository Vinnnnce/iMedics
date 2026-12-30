"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { useVideoCall } from "./use-video-call";

type Call = ReturnType<typeof useVideoCall>;
export type CallStageProps = Omit<Call, "join"> & { onJoin: () => void; waitingFor: string; error: string | null; children?: ReactNode };

/** The call screen shared by patients, doctors and invited guests. */
export function CallStage({ recording, state, others, videoOn, muted, weakNetwork, error, localRef, remoteRef, onJoin, leave, toggleVideo, toggleMute, waitingFor, children }: CallStageProps) {
  const inCall = state === "connected" || state === "reconnecting";
  const status = {
    idle: "Calls start with audio only to save data. Turn video on whenever you like.",
    connecting: "Connecting…",
    connected: others === 0 ? `Waiting for ${waitingFor} to join…` : "Connected",
    reconnecting: "Connection lost. Reconnecting…",
    left: "You have left the call.",
  }[state];

  return (
    <div className="space-y-4">
      <p role="status" className="text-sm text-muted-foreground">{status}</p>
      {recording && (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-destructive px-3 py-2 text-sm font-semibold text-destructive">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-destructive" />Recording: audio from this call is being recorded
        </p>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {inCall && weakNetwork && videoOn && <p className="text-sm text-muted-foreground">Your network is weak. Turning video off will keep the audio clearer.</p>}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div ref={remoteRef} className="space-y-2" />
        <div ref={localRef} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" aria-pressed={videoOn} onClick={toggleVideo}>{videoOn ? "Turn video off" : "Turn video on"}</Button>
        {inCall ? (
          <>
            <Button type="button" variant="outline" aria-pressed={muted} onClick={toggleMute}>{muted ? "Unmute" : "Mute"}</Button>
            <Button type="button" variant="outline" onClick={leave}>Leave</Button>
          </>
        ) : (
          <Button type="button" disabled={state === "connecting"} onClick={onJoin}>{state === "left" ? "Rejoin" : "Join call"}</Button>
        )}
        {children}
      </div>
    </div>
  );
}
