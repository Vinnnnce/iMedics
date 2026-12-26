"use client";

import { useCallback, useEffect, useState } from "react";

export interface ApiState<T> { data: T | null; error: string | null; loading: boolean; reload: () => void }
interface Result<T> { generation: number; data: T | null; error: string | null }

/** Small fetch hook: loads JSON, exposes a reload, and surfaces the server's safe error message plus its reference id. */
export function useApi<T>(url: string | null): ApiState<T> {
  const [result, setResult] = useState<Result<T> | null>(null);
  const [tick, setTick] = useState(0);
  const [request, setRequest] = useState({ url, tick, generation: 0 });
  let generation = request.generation;
  if (request.url !== url || request.tick !== tick) {
    generation += 1;
    setRequest({ url, tick, generation });
  }
  useEffect(() => {
    if (!url) return;
    let active = true;
    fetch(url).then(async (res) => {
      const body = await res.json().catch(() => ({}));
      if (!active) return;
      if (!res.ok) setResult({ generation, data: null, error: `${body.error ?? "Request failed"}${body.correlationId ? ` (reference ${body.correlationId})` : ""}` });
      else setResult({ generation, data: body as T, error: null });
    }).catch(() => { if (active) setResult({ generation, data: null, error: "Network error" }); });
    return () => { active = false; };
  }, [url, generation]);
  const current = result?.generation === generation ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: Boolean(url) && !current, reload: useCallback(() => setTick((t) => t + 1), []) };
}

export async function sendJson(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data: res.ok ? data : { ...data, error: `${data.error ?? "Request failed"}${data.correlationId ? ` (reference ${data.correlationId})` : ""}` } };
}
