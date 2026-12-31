"use client";

import type { ReactNode } from "react";
import { Loader2, LogOut, Mic, MicOff, Phone, Radio, Video, VideoOff, Wifi, WifiOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { useVideoCall } from "./use-video-call";

type Call = ReturnType<typeof useVideoCall>;
export type CallStageProps = Omit<Call, "join"> & { onJoin: () => void; waitingFor: string; error: string | null; children?: ReactNode };

/** The call surface shared by patients, doctors and invited guests. */
export function CallStage({ recording, state, others, videoOn, muted, weakNetwork, error, localRef, remoteRef, onJoin, leave, toggleVideo, toggleMute, waitingFor, children }: CallStageProps) {
  const inCall = state === "connected" || state === "reconnecting";
  const busy = state === "connecting" || state === "reconnecting";
  const headline = {
    idle: "Ready when you are",
    connecting: "Connecting…",
    connected: others === 0 ? `Waiting for ${waitingFor} to join…` : "Connected",
    reconnecting: "Connection lost. Reconnecting…",
    left: "You have left the call",
  }[state];
  const hint = state === "idle"
    ? "Calls start with audio only to save data. Turn video on whenever you like."
    : state === "connected" && others === 0 ? "We have let them know you are here. Keep this page open." : null;

  return (
    <div className="@container space-y-3">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <section aria-label="Call" className="relative aspect-3/4 overflow-hidden rounded-2xl border border-border bg-muted @lg:aspect-video">
        {/* Sits under the remote video, so nothing shifts when it arrives. */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
          {busy ? <Loader2 aria-hidden="true" className="size-8 text-muted-foreground motion-safe:animate-spin" /> : <Phone aria-hidden="true" className="size-8 text-muted-foreground" />}
          <p role="status" className="text-base font-medium">{headline}</p>
          {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
        </div>
        <div ref={remoteRef} className="absolute inset-0 [&_video]:size-full [&_video]:object-cover" />
        <div ref={localRef} className="absolute end-3 bottom-3 w-1/4 min-w-24 overflow-hidden rounded-lg border border-border bg-background empty:hidden [&_video]:w-full" />

        <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-2">
          {recording && (
            <Badge role="alert" variant="outline" className="border-destructive bg-background text-destructive">
              <Radio aria-hidden="true" />Recording audio
            </Badge>
          )}
          {inCall && (
            <Badge variant="outline" className="bg-background">
              {weakNetwork ? <WifiOff aria-hidden="true" /> : <Wifi aria-hidden="true" />}
              {weakNetwork ? (videoOn ? "Weak network: turn video off" : "Weak network") : "Network good"}
            </Badge>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {inCall && (
          <Button type="button" size="touch" variant={muted ? "secondary" : "outline"} aria-pressed={muted} onClick={toggleMute}>
            {muted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}{muted ? "Unmute" : "Mute"}
          </Button>
        )}
        <Button type="button" size="touch" variant="outline" onClick={toggleVideo}>
          {videoOn ? <VideoOff aria-hidden="true" /> : <Video aria-hidden="true" />}{videoOn ? "Turn video off" : "Turn video on"}
        </Button>
        {inCall ? (
          <Button type="button" size="touch" variant="destructive" onClick={leave}>
            <LogOut aria-hidden="true" />Leave
          </Button>
        ) : (
          <Button type="button" size="touch" disabled={busy} onClick={onJoin}>
            <Phone aria-hidden="true" />{state === "left" ? "Rejoin" : "Join call"}
          </Button>
        )}
        {children}
      </div>
    </div>
  );
}
