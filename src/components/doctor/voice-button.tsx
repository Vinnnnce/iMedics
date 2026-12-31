"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_VOICE_SECONDS } from "@/lib/assistant/features";

/** Records a short request and returns it as text. The doctor checks the text before running it. */
export function VoiceButton({ onText, onError, disabled }: { onText: (text: string) => void; onError: (message: string) => void; disabled: boolean }) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [state, setState] = useState<"idle" | "recording" | "sending">("idle");

  // Leaving the page must release the microphone.
  useEffect(() => () => {
    const active = recorder.current;
    if (!active) return;
    active.onstop = null;
    active.stream.getTracks().forEach((track) => track.stop());
  }, []);

  async function send(blob: Blob) {
    setState("sending");
    try {
      const response = await fetch("/api/doctor/assistant/transcribe", { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Voice input failed");
      if (!body.text) throw new Error("I didn't hear anything");
      onText(body.text);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Voice input failed");
    } finally {
      setState("idle");
    }
  }

  async function start() {
    onError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const next = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const limit = window.setTimeout(() => next.state === "recording" && next.stop(), MAX_VOICE_SECONDS * 1000);
      next.ondataavailable = (event) => chunks.push(event.data);
      next.onstop = () => {
        window.clearTimeout(limit);
        stream.getTracks().forEach((track) => track.stop());
        void send(new Blob(chunks, { type: next.mimeType.split(";")[0] }));
      };
      next.start();
      recorder.current = next;
      setState("recording");
    } catch {
      onError("Allow microphone access to use voice, or type your request.");
    }
  }

  const recording = state === "recording";
  return (
    <Button type="button" size="touch" variant={recording ? "destructive" : "outline"} disabled={disabled || state === "sending"}
      onClick={() => (recording ? recorder.current?.stop() : start())} aria-pressed={recording}>
      {recording ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
      {recording ? "Stop" : state === "sending" ? "Listening…" : "Speak"}
    </Button>
  );
}
