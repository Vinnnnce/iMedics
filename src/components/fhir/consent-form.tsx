"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import type { AuthorizeParams } from "@/lib/fhir/smart/authorize";

export function ConsentForm({ request, groups }: { request: AuthorizeParams; groups: { key: string; label: string }[] }) {
  const [selected, setSelected] = useState(() => new Set(groups.map((group) => group.key)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const answer = async (allow: boolean) => {
    setBusy(true);
    setError("");
    try {
      const { redirectUrl } = await apiClient.post<{ redirectUrl: string }>("/fhir/oauth/authorize", { request, allow, groups: [...selected] });
      window.location.assign(redirectUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <fieldset className="space-y-1">
        <legend className="mb-2 text-sm font-semibold">It will be able to read:</legend>
        {groups.map((group) => (
          <label key={group.key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
            <input type="checkbox" className="size-4" checked={selected.has(group.key)} onChange={() => toggle(group.key)} />
            {group.label}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button size="touch" disabled={busy || selected.size === 0} onClick={() => answer(true)}>
          {busy ? "Please wait…" : "Allow for 1 hour"}
        </Button>
        <Button size="touch" variant="outline" disabled={busy} onClick={() => answer(false)}>Do not allow</Button>
      </div>
    </div>
  );
}
