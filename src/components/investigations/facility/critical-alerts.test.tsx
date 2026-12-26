// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import { CriticalAlerts } from "./critical-alerts";

vi.mock("@/lib/api-client", () => ({ apiClient: { get: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("reports a failed alert request instead of presenting it as an empty list and allows retry", async () => {
  vi.mocked(apiClient.get).mockRejectedValueOnce(new Error("unavailable")).mockResolvedValueOnce({ alerts: [] });
  render(<CriticalAlerts />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("No critical-result alerts.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No critical-result alerts.")).toBeTruthy();
  expect(apiClient.get).toHaveBeenCalledTimes(2);
});
