// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: { put: mocks.put },
}));
vi.mock("@/components/ui/calendar", () => ({
  Calendar: () => <div data-testid="availability-calendar" />,
}));

import { ScheduleEditor } from "./schedule-editor";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.put.mockResolvedValue(undefined);
});

afterEach(cleanup);

it("adds and publishes an availability window from the empty state", async () => {
  render(<ScheduleEditor initial={[]} initialTimeZone="Europe/London" />);

  expect(screen.getByText("No availability windows yet")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add window" }));

  expect(screen.getByLabelText("Day")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Remove Monday availability window" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Publish availability" }));

  await waitFor(() => {
    expect(mocks.put).toHaveBeenCalledWith("/doctors/me/schedule", {
      slots: [{ dayOfWeek: 1, startTime: "09:00", endTime: "12:00", slotMinutes: 30, bufferMinutes: 0 }],
      timeZone: "Europe/London",
    });
  });
  expect(screen.getByRole("status").textContent).toBe("Availability published.");
});
