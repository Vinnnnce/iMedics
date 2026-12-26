// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/components/doctor/icd10-picker", () => ({
  Icd10Picker: () => null,
}));
vi.mock("@/components/doctor/consultation-tools", () => ({
  ConsultationTemplatePicker: () => null,
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children, ...props }: React.HTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
}));

import DoctorConsultationsPage from "./page";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.includes("/api/patients") ? { patients: [] } : { consultations: [] }),
  })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers an add-patient action when the consultation form has no patients to select", async () => {
  render(<DoctorConsultationsPage />);

  expect(screen.getByRole("heading", { name: "Write Consultation" })).toBeTruthy();
  await waitFor(() => {
    expect(screen.getByText("No patients are available in your care yet.")).toBeTruthy();
  });
  expect(screen.getByRole("link", { name: "Add patient" }).getAttribute("href")).toBe("/patients/new");
});
