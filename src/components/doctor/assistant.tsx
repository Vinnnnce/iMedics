"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { VoiceButton } from "@/components/doctor/voice-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { MAX_COMMAND_LENGTH } from "@/lib/assistant/features";
import type { AssistantResult } from "@/lib/assistant/types";

const EXAMPLES = ["Today's appointments", "Visits to finish", "Allergies for …", "Latest results for …", "Summary for …"];
const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong");

function Draft({ draft }: { draft: NonNullable<AssistantResult["draft"]> }) {
  const [body, setBody] = useState(draft.body);
  const [state, setState] = useState<"editing" | "sending" | "sent">("editing");
  const [error, setError] = useState("");

  async function send() {
    setState("sending");
    setError("");
    try {
      const { id } = await apiClient.post<{ id: string }>("/conversations", { patientId: draft.patientId });
      await apiClient.post(`/conversations/${id}/messages`, { body: body.trim() });
      setState("sent");
    } catch (cause) {
      setError(messageOf(cause));
      setState("editing");
    }
  }

  if (state === "sent") return <p role="status" className="text-sm">Sent to {draft.patientName}. <Link className="underline" href="/doctor/chat">Open messages</Link></p>;
  return (
    <div className="space-y-2">
      <Label htmlFor="assistant-draft">Message to {draft.patientName}</Label>
      <Textarea id="assistant-draft" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button size="touch" disabled={state === "sending" || !body.trim()} onClick={send}>{state === "sending" ? "Sending…" : "Send"}</Button>
    </div>
  );
}

export function DoctorAssistant() {
  const [command, setCommand] = useState("");
  const [result, setResult] = useState<{ id: number; data: AssistantResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(request: object) {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await apiClient.post<AssistantResult>("/doctor/assistant", request);
      // A fresh id resets any half-edited draft from the previous answer.
      setResult((previous) => ({ id: (previous?.id ?? 0) + 1, data }));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (command.trim().length >= 2) void ask({ command: command.trim() });
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-2">
        <Label htmlFor="assistant-command">What do you need?</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input id="assistant-command" className="h-11" value={command} maxLength={MAX_COMMAND_LENGTH} onChange={(e) => setCommand(e.target.value)} autoComplete="off" />
          <Button type="submit" size="touch" disabled={busy || command.trim().length < 2}>{busy ? "Working…" : "Ask"}</Button>
          <VoiceButton onText={setCommand} onError={setError} disabled={busy} />
        </div>
        <ul className="flex flex-wrap gap-2" aria-label="Examples">
          {EXAMPLES.map((example) => (
            <li key={example}><Button type="button" variant="outline" size="sm" onClick={() => setCommand(example.replace("…", ""))}>{example}</Button></li>
          ))}
        </ul>
      </form>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div aria-live="polite">
        {result && (
          <Card key={result.id}>
            <CardHeader><CardTitle className="text-base">{result.data.title}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {result.data.note && <p className="text-sm text-muted-foreground">{result.data.note}</p>}
              {result.data.items.length === 0 && !result.data.note && !result.data.draft && <p className="text-sm text-muted-foreground">Nothing to show.</p>}
              {result.data.items.length > 0 && (
                <ul className="divide-y divide-border">
                  {result.data.items.map((item, index) => (
                    <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div className="min-w-0 text-sm">
                        <p className="font-medium">{item.href ? <Link className="underline-offset-4 hover:underline" href={item.href}>{item.primary}</Link> : item.primary}</p>
                        {item.secondary && <p className="text-muted-foreground">{item.secondary}</p>}
                      </div>
                      {item.choose && <Button size="sm" variant="outline" disabled={busy} onClick={() => ask(item.choose!)}>Choose</Button>}
                    </li>
                  ))}
                </ul>
              )}
              {result.data.draft && <Draft draft={result.data.draft} />}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
