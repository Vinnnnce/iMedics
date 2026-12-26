// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "./use-api";
import { PharmacyInventory } from "./pharmacy-inventory";

vi.mock("./use-api", () => ({ api: vi.fn(), inputClass: "" }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("offers recovery instead of an indefinite loading state when inventory fails", async () => {
  let fail = true;
  vi.mocked(api).mockImplementation(async (url) => {
    if (fail && url.includes("/inventory")) throw new Error("Inventory unavailable");
    if (url.includes("/inventory")) return { batches: [], summary: null };
    if (url.includes("/suppliers")) return { suppliers: [] };
    if (url.includes("/purchase-orders")) return { orders: [] };
    return { events: [] };
  });
  render(<PharmacyInventory />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("Loading stock…")).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Retry loading inventory" }));
  expect(await screen.findByText(/No stock batches tracked yet/)).toBeTruthy();
});
