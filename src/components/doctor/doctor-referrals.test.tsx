// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/api-client", () => ({
  apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

import { DoctorReferrals } from "./doctor-referrals";

const referral = (id: string, firstName: string) => ({
  id,
  status: "PENDING" as const,
  note: "Referral note for test case.",
  responseNote: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  handledAt: null,
  patient: { id: `patient-${id}`, caseNumber: `CASE-${id}`, firstName, lastName: "Patient" },
  case: null,
  fromDoctor: { id: "doctor-from", specialty: null, user: { name: "Referring Doctor" } },
  toDoctor: { id: "doctor-to", specialty: null, user: { name: "Receiving Doctor" } },
});

afterEach(cleanup);

it("switches between the preloaded incoming and outgoing referral lists", () => {
  render(
    <DoctorReferrals
      initialDirection="incoming"
      initialReferrals={{
        incoming: [referral("in", "Incoming")],
        outgoing: [referral("out", "Outgoing")],
      }}
    />,
  );

  expect(screen.getByText(/Incoming Patient/)).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "outgoing" }));

  expect(screen.getByText(/Outgoing Patient/)).toBeTruthy();
  expect(screen.queryByText(/Incoming Patient/)).toBeNull();
});

it("shows a clear empty state for incoming referrals", () => {
  render(<DoctorReferrals initialReferrals={{ incoming: [], outgoing: [] }} />);

  expect(screen.getByRole("heading", { name: "No incoming referrals" })).toBeTruthy();
  expect(screen.getByText("Referrals from colleagues will appear here.")).toBeTruthy();
});
