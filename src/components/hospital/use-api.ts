"use client";

import { useCallback, useEffect, useState } from "react";

export interface ApiState<T> { data: T | null; error: string | null; loading: boolean; reload: () => void }

/** Small fetch hook: loads JSON, exposes a reload, and surfaces the server's safe error message plus its reference id. */
export function useApi<T>(url: string | null): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let active = true;
    fetch(url).then(async (res) => {
      if (!active) return;
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(`${body.error ?? "Request failed"}${body.correlationId ? ` (reference ${body.correlationId})` : ""}`); setData(null); }
      else { setData(body as T); setError(null); }
      setLoading(false);
    }).catch(() => { if (active) { setError("Network error"); setLoading(false); } });
    return () => { active = false; };
  }, [url, tick]);
  return { data, error, loading, reload: useCallback(() => setTick((t) => t + 1), []) };
}

export async function sendJson(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data: res.ok ? data : { ...data, error: `${data.error ?? "Request failed"}${data.correlationId ? ` (reference ${data.correlationId})` : ""}` } };
}
