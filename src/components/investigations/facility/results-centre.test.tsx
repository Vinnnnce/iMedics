// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import { ResultsCentre } from "./results-centre";

vi.mock("@/lib/api-client", () => ({ apiClient: { get: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("distinguishes a worklist failure from an empty result and retries", async () => {
  vi.mocked(apiClient.get).mockRejectedValueOnce(new Error("unavailable")).mockResolvedValueOnce({ items: [], departmentCounts: [] });
  render(<ResultsCentre domains={["DIAGNOSTIC"]} categories={[]} canManageCatalogue={false} analytics={{ open: 0, overdue: 0, releasedLast30Days: 0, avgTurnaroundHours: null, onTimePercent: null, rejectedSpecimens30Days: 0, openCriticalAlerts: 0 }} />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("Nothing in this worklist.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Nothing in this worklist.")).toBeTruthy();
});
