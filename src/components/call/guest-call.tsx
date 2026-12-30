"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { CallStage } from "./call-stage";
import { useVideoCall } from "./use-video-call";

export function GuestCall({ token }: { token: string }) {
  const [code, setCode] = useState("");
  const [agrees, setAgrees] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const getCredentials = useCallback(() => apiClient.post<{ token: string; roomName: string }>(`/public/call-guest/${token}/join`, { code, agreesToRecording: agrees }), [token, code, agrees]);
  const { join, error, ...call } = useVideoCall(getCredentials);

  async function sendCode() {
    setSendError(null);
    try {
      const result = await apiClient.post<{ sentTo: string }>(`/public/call-guest/${token}/code`);
      setSentTo(result.sentTo);
    } catch (cause) {
      setSendError(cause instanceof Error ? cause.message : "Could not send the code");
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
      <h1 className="text-xl font-semibold tracking-tight">Join a Medic1905 call</h1>
      {call.state === "idle" && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">You are joining a private consultation as a guest. Keep what you hear confidential.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={sendCode}>{sentTo ? "Send a new code" : "Send my code"}</Button>
            <Input aria-label="Verification code" inputMode="numeric" autoComplete="one-time-code" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} className="w-32" />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={agrees} onChange={(e) => setAgrees(e.target.checked)} className="mt-1" />
            I agree that this call may be audio recorded. If you do not agree, you can still join and nothing will be recorded while you are on the call.
          </label>
          {sentTo && <p role="status" className="text-xs text-muted-foreground">Code sent to {sentTo}. Enter it, then join.</p>}
        </div>
      )}
      {call.state === "left" ? (
        <p role="status" className="text-sm text-muted-foreground">You have left the call. Ask the doctor for a new invitation to return.</p>
      ) : (
        <CallStage {...call} error={error ?? sendError} onJoin={join} waitingFor="the consultation" />
      )}
    </main>
  );
}
