// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiError, apiClient } from "@/lib/api-client";
import { ModuleSwitches } from "./module-switches";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/api-client", () => ({ ApiError: class extends Error { status = 409; }, apiClient: { post: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("publishes an audited global switch change and displays its returned state", async () => {
  vi.mocked(apiClient.post).mockResolvedValue({ result: { revision: 1, mode: "DISABLED" } });
  render(<ModuleSwitches canManage initialSwitches={[{ resource: "PATIENTS", mode: "ENABLED", revision: 0, otherPolicies: 1 }]} />);

  fireEvent.click(screen.getByRole("button", { name: "Turn off patients" }));
  fireEvent.change(screen.getByLabelText("Reason for change"), { target: { value: "Planned maintenance for patient records" } });
  fireEvent.change(screen.getByLabelText("Type APPLY POLICY to confirm"), { target: { value: "APPLY POLICY" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply global switch" }));

  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith("/admin/control", expect.objectContaining({
    action: "POLICY", key: "global-switch.PATIENTS", expectedRevision: 0, resource: "PATIENTS", mode: "DISABLED",
    reason: "Planned maintenance for patient records", confirmation: "APPLY POLICY",
  })));
  expect(await screen.findByText("Global switch off")).toBeTruthy();
  expect(screen.getByText("1 other policy may also apply.")).toBeTruthy();
  expect(refresh).toHaveBeenCalled();
});

it("shows errors without changing the displayed state", async () => {
  vi.mocked(apiClient.post).mockRejectedValue(new Error("Fresh MFA required"));
  render(<ModuleSwitches canManage initialSwitches={[{ resource: "PATIENTS", mode: "ENABLED", revision: 0, otherPolicies: 0 }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Turn off patients" }));
  fireEvent.change(screen.getByLabelText("Reason for change"), { target: { value: "Planned maintenance for patient records" } });
  fireEvent.change(screen.getByLabelText("Type APPLY POLICY to confirm"), { target: { value: "APPLY POLICY" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply global switch" }));

  expect((await screen.findByRole("alert")).textContent).toContain("Fresh MFA required");
  expect(screen.getByText("Global switch on")).toBeTruthy();
});

it("does not allow a viewer to change switches", () => {
  render(<ModuleSwitches canManage={false} initialSwitches={[{ resource: "PATIENTS", mode: "ENABLED", revision: 0, otherPolicies: 0 }]} />);
  expect((screen.getByRole("button", { name: "Turn off patients" }) as HTMLButtonElement).disabled).toBe(true);
});

it("refreshes stale switch data after a conflicting revision", async () => {
  vi.mocked(apiClient.post).mockRejectedValue(new ApiError(409, "Policy changed"));
  const { rerender } = render(<ModuleSwitches canManage initialSwitches={[{ resource: "PATIENTS", mode: "ENABLED", revision: 0, otherPolicies: 0 }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Turn off patients" }));
  fireEvent.change(screen.getByLabelText("Reason for change"), { target: { value: "Planned maintenance for patient records" } });
  fireEvent.change(screen.getByLabelText("Type APPLY POLICY to confirm"), { target: { value: "APPLY POLICY" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply global switch" }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  rerender(<ModuleSwitches canManage initialSwitches={[{ resource: "PATIENTS", mode: "DISABLED", revision: 1, otherPolicies: 0 }]} />);
  await waitFor(() => expect(screen.getByText("Global switch off")).toBeTruthy());
});
