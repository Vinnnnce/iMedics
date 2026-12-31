"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { announceNotificationsChanged } from "@/lib/notifications/client-events";

type Result = Record<"inApp" | "email" | "push", "sent" | "not_configured" | "no_device" | "failed">;

const CHANNEL_LABEL = { inApp: "In the app", email: "Email", push: "Push" } as const;
const RESULT_LABEL = {
  sent: "Sent",
  not_configured: "Not set up on the server",
  no_device: "Turn push on for this browser first",
  failed: "The provider refused it. Check the server logs",
} as const;

/** Shows which notification channels work, instead of leaving people to guess. */
export function NotificationTest() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await apiClient.post<Result>("/notifications/test"));
      announceNotificationsChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the test");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <Button type="button" variant="outline" size="touch" disabled={busy} onClick={send}>
        {busy ? "Sending…" : "Send a test notification"}
      </Button>
      <div role="status">
        {result && (
          <dl className="space-y-1 text-sm">
            {(Object.keys(CHANNEL_LABEL) as (keyof Result)[]).map((channel) => (
              <div key={channel} className="flex flex-wrap gap-x-2">
                <dt className="font-medium">{CHANNEL_LABEL[channel]}:</dt>
                <dd className="text-muted-foreground">{RESULT_LABEL[result[channel]]}</dd>
              </div>
            ))}
          </dl>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
