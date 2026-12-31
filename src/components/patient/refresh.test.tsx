// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiClient: { get: mocks.get } }));
vi.mock("sonner", () => ({ toast: { error: mocks.error, success: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { PatientRecords } from "./records";
import { PatientReminders } from "./reminders";
import { PatientSafety } from "./safety";
import { LabResultUpload } from "./lab-result-upload";

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

it("distinguishes a document loading failure from an empty list and retries", async () => {
  mocks.get.mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce({ documents: [] });
  render(<PatientRecords />);

  expect((await screen.findByRole("alert")).textContent).toContain("Could not load your documents");
  expect(screen.queryByText(/No documents yet/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/No documents yet/)).toBeTruthy();
  expect(mocks.get).toHaveBeenCalledTimes(2);
});

it("reports an empty filtered document list rather than suggesting an upload", async () => {
  mocks.get.mockResolvedValue({ documents: [] });
  render(<PatientRecords />);
  await screen.findByText(/No documents yet/);
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by category" }), { target: { value: "LAB_REPORT" } });
  expect(screen.getByText("No documents match your search or filter.")).toBeTruthy();
});

it("does not present default safety settings as saved settings when loading fails", async () => {
  mocks.get.mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce({ rule: null, contacts: [], alerts: [] });
  render(<PatientSafety />);

  expect((await screen.findByRole("alert")).textContent).toContain("Could not load your safety settings");
  expect(screen.queryByText("Monitoring rule")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.getByText("Monitoring rule")).toBeTruthy());
});

it("announces reminder schedule selections", async () => {
  mocks.get.mockResolvedValue({ reminders: [], doses: [], adherence: null });
  render(<PatientReminders />);
  await screen.findByText(/No reminders yet/);
  fireEvent.click(screen.getByRole("button", { name: /New reminder/ }));
  const selected = screen.getByRole("button", { pressed: true });
  fireEvent.click(selected);
  expect(selected.getAttribute("aria-pressed")).toBe("false");
});

it("labels the source file input and announces upload validation errors", () => {
  render(<LabResultUpload />);
  expect(screen.getByLabelText("Original report files")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: /authentic/ }));
  fireEvent.click(screen.getByRole("button", { name: /Upload laboratory report/ }));
  expect(screen.getByRole("alert").textContent).toContain("at least one test result");
});
