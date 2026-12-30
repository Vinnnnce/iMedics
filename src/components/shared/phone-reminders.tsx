"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

type Channel = "SMS" | "WHATSAPP";
interface Status { available: Channel[]; subscriptions: { channel: Channel; phone: string }[] }
const LABEL: Record<Channel, string> = { SMS: "SMS", WHATSAPP: "WhatsApp" };

/** Opt in to appointment reminders by phone. Renders nothing until a sender is configured. */
export function PhoneReminders() {
  const [status, setStatus] = useState<Status | null>(null);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<{ channel: Channel; phone: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => apiClient.get<Status>("/notifications/phone").then(setStatus).catch(() => setStatus(null));
  useEffect(() => void load(), []);

  if (!status?.available?.length) return null;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const requestCode = (channel: Channel) => run(async () => {
    const sent = await apiClient.post<{ phone: string }>("/notifications/phone", { phone });
    setPending({ channel, phone: sent.phone });
  });
  const confirm = () => run(async () => {
    await apiClient.put("/notifications/phone", { ...pending, code });
    setPending(null);
    setCode("");
    await load();
  });
  const turnOff = (channel: Channel) => run(async () => {
    await apiClient.delete(`/notifications/phone?channel=${channel}`);
    await load();
  });

  return (
    <div className="space-y-2 border-t border-border pt-4">
      <p className="text-sm font-medium">Appointment reminders by phone</p>
      <p className="text-xs text-muted-foreground">Messages contain only the date, time and a sign-in link.</p>
      {status.subscriptions.map((s) => (
        <p key={s.channel} className="flex items-center justify-between gap-2 text-sm">
          {LABEL[s.channel]} to {s.phone}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => turnOff(s.channel)}>Turn off</Button>
        </p>
      ))}
      {pending ? (
        <div className="flex flex-wrap gap-2">
          <Input aria-label="Verification code" inputMode="numeric" autoComplete="one-time-code" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} className="w-32" />
          <Button size="sm" disabled={busy || !code} onClick={confirm}>Confirm</Button>
          <Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Input aria-label="Phone number" type="tel" autoComplete="tel" placeholder="0803 000 0000" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-48" />
          {status.available.map((channel) => (
            <Button key={channel} size="sm" variant="outline" disabled={busy || !phone} onClick={() => requestCode(channel)}>Use {LABEL[channel]}</Button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
