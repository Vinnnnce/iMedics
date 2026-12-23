// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ post: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ isLoaded: true, user: { primaryEmailAddress: { emailAddress: "staff@example.org" }, passwordEnabled: true } }),
  UserProfile: () => null,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }) }));
vi.mock("@/lib/api-client", () => ({ apiClient: { post: mocks.post } }));

import { StaffActivation } from "./staff-activation";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each(["AB3CD4EF", "a".repeat(64)])("submits code %s and policy acknowledgements before opening the staff profile", async (code) => {
  mocks.post.mockResolvedValue({});
  render(<StaffActivation policyVersion="v1" />);
  fireEvent.change(screen.getByLabelText("Activation code"), { target: { value: code } });
  fireEvent.click(screen.getByRole("checkbox", { name: /terms/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /privacy/ }));
  fireEvent.click(screen.getByRole("button", { name: "Activate access" }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/facility-invitations/activate", {
    code, termsAccepted: true, privacyAccepted: true, policyVersion: "v1",
  }));
  expect(mocks.replace).toHaveBeenCalledWith("/lab/me");
});
