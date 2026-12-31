"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

interface Consent { recording: boolean; aiProcessing: boolean; active: boolean }
const POLL_MS = 5000;

/** The patient chooses on their own screen; the doctor sees the choice and controls recording within it. */
export function ConsentPanel({ appointmentId, isDoctor, inCall }: { appointmentId: string; isDoctor: boolean; inCall: boolean }) {
  const base = `/appointments/${appointmentId}/call`;
  const [consent, setConsent] = useState<Consent | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = useCallback(() => apiClient.get<Consent>(`${base}/consent`).then(setConsent).catch(() => {}), [base]);
  useEffect(() => {
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }
  const choose = (recording: boolean, aiProcessing: boolean) => run(() => apiClient.put(`${base}/consent`, { recording, aiProcessing }));

  if (!consent) return null;

  return (
    <section aria-labelledby="consent-heading" className="space-y-3 rounded-2xl border border-border bg-card p-5 text-sm">
      <h2 id="consent-heading" className="font-semibold">Recording and AI notes</h2>
      {isDoctor ? (
        <>
          <p>{consent.recording ? `Your patient allows recording${consent.aiProcessing ? " and AI notes" : ", but not AI notes"}.` : "Your patient has not allowed recording."}</p>
          {!inCall && consent.aiProcessing && !consent.active && (
            <>
              <Button size="touch" variant="outline" disabled={busy} onClick={() => run(async () => { await apiClient.post(`${base}/transcript`); setDone(true); })}>
                {busy ? "Transcribing…" : "Create transcript"}
              </Button>
              {done && <p role="status">Transcript saved. Open the clinical workspace to draft and sign the note.</p>}
            </>
          )}
          {inCall && (consent.recording || consent.active) && (
            <Button size="touch" variant="outline" disabled={busy} onClick={() => run(() => apiClient.post(`${base}/recording`, { recording: !consent.active }))}>
              {consent.active ? "Stop recording" : "Start recording"}
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="text-muted-foreground">
            With your permission, the sound of this call (never video) is recorded so your doctor can write accurate notes. If you also allow AI notes,
            Google&apos;s AI turns the audio into a draft that your doctor checks. The audio is deleted after your doctor signs the note, or within 30 days. You can say no,
            and you can change your mind at any time.
          </p>
          <div className="flex flex-wrap gap-2">
            {!consent.aiProcessing && <Button size="touch" variant="outline" disabled={busy} onClick={() => choose(true, true)}>Allow recording and AI notes</Button>}
            {consent.recording && <Button size="touch" variant="destructive" disabled={busy} onClick={() => choose(false, false)}>Withdraw and delete audio</Button>}
          </div>
          <p role="status">{consent.recording ? `You allow recording${consent.aiProcessing ? " and AI notes" : ""}.` : "Nothing will be recorded."}</p>
        </>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </section>
  );
}
