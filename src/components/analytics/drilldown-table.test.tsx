// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DrilldownTable } from "./drilldown-table";

let search = "key=admissions&identified=1";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("./charts", () => ({
  DataTable: ({ rows }: { rows: unknown }) => <div>{JSON.stringify(rows)}</div>,
}));
vi.mock("./dashboard-view", () => ({ rangeQuery: () => "" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  search = "key=admissions&identified=1";
});

it("removes identified records immediately when switching to a de-identified view", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ title: "Admissions", period: { label: "Today", startDate: "2026-01-01", endDate: "2026-01-01" }, total: 1, pageSize: 10, columns: [], rows: [{ case: "CASE-123" }] }) })
    .mockReturnValueOnce(new Promise(() => {})));
  const { rerender } = render(<DrilldownTable canIdentify />);
  expect(await screen.findByText(/CASE-123/)).toBeTruthy();
  search = "key=admissions&identified=0";
  rerender(<DrilldownTable canIdentify />);
  expect(screen.queryByText(/CASE-123/)).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Loading records");
});
