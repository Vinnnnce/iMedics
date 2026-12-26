// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useApi } from "./use-api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("does not display a previous ward's data while another ward loads or is deselected", async () => {
  let resolveSecond!: (value: { ok: boolean; json: () => Promise<{ name: string }> }) => void;
  const second = new Promise<{ ok: boolean; json: () => Promise<{ name: string }> }>((resolve) => { resolveSecond = resolve; });
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ name: "Ward A" }) })
    .mockReturnValueOnce(second));
  const { result, rerender } = renderHook(({ url }) => useApi<{ name: string }>(url), { initialProps: { url: "/ward-a" as string | null } });

  await waitFor(() => expect(result.current.data?.name).toBe("Ward A"));
  rerender({ url: "/ward-b" });
  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(true);
  rerender({ url: null });
  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(false);
  await act(async () => { resolveSecond({ ok: true, json: async () => ({ name: "Ward B" }) }); await second; });
  expect(result.current.data).toBeNull();
});

it("exposes loading and clears an error when retry succeeds", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Unavailable" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ name: "Ward A" }) }));
  const { result } = renderHook(() => useApi<{ name: string }>("/ward-a"));
  await waitFor(() => expect(result.current.error).toBe("Unavailable"));
  act(() => result.current.reload());
  expect(result.current.loading).toBe(true);
  expect(result.current.error).toBeNull();
  await waitFor(() => expect(result.current.data?.name).toBe("Ward A"));
});

it("loads a ward again without showing an older result when returning to it", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ name: "Old ward A" }) })
    .mockReturnValue(new Promise(() => {})));
  const { result, rerender } = renderHook(({ url }) => useApi<{ name: string }>(url), { initialProps: { url: "/ward-a" } });
  await waitFor(() => expect(result.current.data?.name).toBe("Old ward A"));
  rerender({ url: "/ward-b" });
  rerender({ url: "/ward-a" });
  expect(result.current.data).toBeNull();
  expect(result.current.loading).toBe(true);
});
