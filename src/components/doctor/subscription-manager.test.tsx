// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiClient: { get: mocks.get } }));

import { SubscriptionManager } from "./subscription-manager";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("offers a retry after loading fails and shows the empty plans state", async () => {
  mocks.get
    .mockRejectedValueOnce(new Error("Unable to load subscription"))
    .mockResolvedValueOnce({ subscription: null, entitlements: {}, plans: [] });

  render(<SubscriptionManager />);

  expect((await screen.findByRole("alert")).textContent).toContain("Unable to load subscription");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No plans are available right now.")).toBeTruthy();
  expect(mocks.get).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull();
});
