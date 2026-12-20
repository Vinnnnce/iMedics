// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), refresh: vi.fn(), push: vi.fn(), openUserProfile: vi.fn() }));
vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({ openUserProfile: mocks.openUserProfile }),
  useReverification: () => mocks.verify,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }) }));

import { AdminMfaVerification } from "./admin-mfa-verification";

describe("administrator MFA verification", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("refreshes after verification and asks the administrator to retry", async () => {
    mocks.verify.mockResolvedValue({ verified: true });
    render(<AdminMfaVerification />);
    fireEvent.click(screen.getByRole("button", { name: "Verify identity" }));
    await screen.findByText("Identity verified. Retry the action you were performing.");
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it("does not claim success when Clerk cannot verify a second factor", async () => {
    mocks.verify.mockResolvedValue({ clerk_error: { reason: "reverification-error" } });
    render(<AdminMfaVerification />);
    fireEvent.click(screen.getByRole("button", { name: "Verify identity" }));
    await screen.findByText(/A fresh second factor could not be verified/);
    expect(mocks.refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Account security" }));
    expect(mocks.openUserProfile).toHaveBeenCalledOnce();
  });

  it("returns an administrator to their workspace after setup verification", async () => {
    mocks.verify.mockResolvedValue({ verified: true });
    render(<AdminMfaVerification returnToAdmin />);
    fireEvent.click(screen.getByRole("button", { name: "Verify identity" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/admin"));
  });

  it("reports cancellation without refreshing", async () => {
    mocks.verify.mockRejectedValue(new Error("cancelled"));
    render(<AdminMfaVerification />);
    fireEvent.click(screen.getByRole("button", { name: "Verify identity" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/cancelled/));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
