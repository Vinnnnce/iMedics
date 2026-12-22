// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OrganizationManager } from "./organization-manager";
import { apiClient } from "@/lib/api-client";

vi.mock("@/lib/api-client", () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("opens staff invitations and surfaces an email delivery failure", async () => {
  vi.mocked(apiClient.get).mockResolvedValue({ facility: { id: "f1", name: "Facility" }, departments: [], staff: [], positions: [], history: [], audit: [] });
  vi.mocked(apiClient.post).mockResolvedValue({ message: "Invitation saved, but email delivery failed. Configure the email provider and resend." });
  render(<OrganizationManager initialTab="Staff" facilities={[{ id: "f1", name: "Facility" }]} />);

  fireEvent.click(await screen.findByRole("button", { name: "Invite professional" }));
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Sample Person" } });
  fireEvent.change(screen.getByLabelText("Professional email"), { target: { value: "sample@example.org" } });
  fireEvent.change(screen.getByLabelText("Job title"), { target: { value: "Nurse" } });
  fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith(
    "/facility/staff?facilityId=f1",
    expect.objectContaining({ fullName: "Sample Person", email: "sample@example.org", professionalTitle: "Nurse" }),
  ));
  expect(await screen.findByText(/email delivery failed/)).toBeTruthy();
});

it("pre-registers staff and shows the one-time code without emailing it", async () => {
  vi.mocked(apiClient.get).mockResolvedValue({ facility: { id: "f1", name: "Facility" }, departments: [], staff: [], positions: [], history: [], audit: [] });
  vi.mocked(apiClient.post).mockResolvedValue({ activationCode: "a".repeat(64), expiresAt: "2030-01-01T00:00:00Z" });
  render(<OrganizationManager initialTab="Staff" facilities={[{ id: "f1", name: "Facility" }]} />);

  fireEvent.click(await screen.findByRole("button", { name: "Invite professional" }));
  fireEvent.change(screen.getByLabelText("Registration method"), { target: { value: "manual" } });
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Sample Person" } });
  fireEvent.change(screen.getByLabelText("Professional email"), { target: { value: "sample@example.org" } });
  fireEvent.change(screen.getByLabelText("Job title"), { target: { value: "Nurse" } });
  fireEvent.click(screen.getByRole("button", { name: "Pre-register staff" }));

  expect(await screen.findByDisplayValue("a".repeat(64))).toBeTruthy();
  expect(apiClient.post).toHaveBeenCalledWith("/facility/staff?facilityId=f1", expect.objectContaining({ manualActivation: true, expiryDays: 1 }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByDisplayValue("a".repeat(64))).toBeNull();
});
