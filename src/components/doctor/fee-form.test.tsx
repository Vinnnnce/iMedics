// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: { put: mocks.put },
}));

import { FeeForm } from "./fee-form";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.put.mockResolvedValue(undefined);
});

afterEach(cleanup);

it("saves a free standard consultation fee and announces success", async () => {
  render(
    <FeeForm
      initial={{
        consultationFee: 0,
        followUpFee: null,
        followUpWindowDays: 14,
        currency: "NGN",
      }}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Save fees" }));

  await waitFor(() => {
    expect(mocks.put).toHaveBeenCalledWith("/doctors/me/fees", {
      consultationFee: 0,
      followUpFee: null,
      followUpWindowDays: 14,
      currency: "NGN",
    });
  });
  expect(screen.getByRole("status").textContent).toContain("Fees saved.");
});
