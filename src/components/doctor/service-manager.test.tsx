// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    delete: mocks.delete,
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.success },
}));

import { ServiceManager } from "./service-manager";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue({ services: [] });
});

afterEach(cleanup);

it("shows a first-service action when the catalogue is empty", async () => {
  render(<ServiceManager currency="NGN" />);

  await waitFor(() => {
    expect(screen.getByRole("heading", { name: "No bookable services yet" })).toBeTruthy();
  });
  expect(screen.getByRole("link", { name: "Add your first service" }).getAttribute("href")).toBe("#service-form");
  expect(document.getElementById("service-form")).toBeTruthy();
});

it("provides an accessible delete action for each service", async () => {
  mocks.get.mockResolvedValue({
    services: [{
      id: "service-1",
      kind: "NEW_PATIENT",
      name: "Initial consultation",
      description: null,
      modes: ["VIDEO"],
      durationMinutes: 30,
      currency: "NGN",
      price: 5000,
      followUpPrice: null,
      followUpWindowDays: null,
      isActive: true,
      icd10Codes: [],
      cancellationTerms: null,
      refundTerms: null,
      includes: [],
      addOns: [],
    }],
  });

  render(<ServiceManager currency="NGN" />);

  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Delete Initial consultation" })).toBeTruthy();
  });
});
