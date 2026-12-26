// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import { InvoiceForm } from "./invoice-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api-client", () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("ignores older patient searches and does not offer a stale match", async () => {
  let resolveFirst!: (value: unknown) => void;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  vi.mocked(apiClient.get).mockReturnValueOnce(first).mockResolvedValueOnce({ patients: [] });
  render(<InvoiceForm />);
  const input = screen.getByLabelText("Patient");
  fireEvent.change(input, { target: { value: "Al" } });
  fireEvent.change(input, { target: { value: "Bob" } });
  expect(await screen.findByText("No matching patients found.")).toBeTruthy();
  await act(async () => { resolveFirst({ patients: [{ id: "p1", firstName: "Alice", lastName: "Test", caseNumber: "C1" }] }); await first; });
  expect(screen.queryByText(/Alice/)).toBeNull();
});

it("reports a search error and retries the same query", async () => {
  vi.mocked(apiClient.get).mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ patients: [] });
  render(<InvoiceForm />);
  fireEvent.change(screen.getByLabelText("Patient"), { target: { value: "Al" } });
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No matching patients found.")).toBeTruthy();
  expect(apiClient.get).toHaveBeenCalledTimes(2);
});
