// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReportsCentre } from "./reports-centre";
import { TargetsEditor } from "./targets-editor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("does not present a failed report load as an empty report list", async () => {
  let fail = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (fail) throw new Error("Unavailable");
    return { ok: true, json: async () => url.endsWith("/reports") ? { catalogue: [], recent: [] } : { definitions: [] } };
  }));
  render(<ReportsCentre />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("No reports generated yet.")).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No reports generated yet.")).toBeTruthy();
});

it("does not present a failed target load as an empty target list", async () => {
  let fail = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (fail) throw new Error("Unavailable");
    return { ok: true, json: async () => url.endsWith("/metrics") ? { metrics: [] } : { targets: [] } };
  }));
  render(<TargetsEditor canManage={false} />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("No targets set yet.")).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No targets set yet.")).toBeTruthy();
});
