import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  patient: {
    findUnique: vi.fn().mockResolvedValue({
      id: "patient-1",
      firstName: "Amina",
      lastName: "Sample",
      dateOfBirth: null,
      bloodGroup: "O+",
      gender: null,
    }),
  },
  appointment: {
    count: vi.fn().mockResolvedValue(1),
    findFirst: vi.fn().mockResolvedValue(null),
    findMany: vi.fn().mockResolvedValue([{
      id: "appointment-1",
      scheduledAt: new Date("2026-12-21T09:30:00.000Z"),
      mode: "VIDEO",
      doctor: { user: { name: "Dr Sample" }, specialty: "General practice" },
    }]),
  },
  labResult: {
    findMany: vi.fn().mockResolvedValue([{
      id: "result-1",
      panelType: "Kidney function",
      status: "VERIFIED",
      testDate: new Date("2026-11-20T09:10:00.000Z"),
      values: [{ id: "value-1" }],
    }]),
    count: vi.fn().mockResolvedValue(0),
  },
  prescription: {
    count: vi.fn().mockResolvedValue(1),
    findMany: vi.fn().mockResolvedValue([{
      id: "prescription-1",
      issuedAt: new Date("2026-11-20T09:10:00.000Z"),
      items: [{ drugName: "Sample medicine", dose: "5 mg", frequency: "Once daily" }],
    }]),
  },
  careCase: { findMany: vi.fn().mockResolvedValue([]) },
  medicationReminder: { findMany: vi.fn().mockResolvedValue([]) },
  admission: { findFirst: vi.fn().mockResolvedValue(null) },
  payment: { count: vi.fn().mockResolvedValue(0) },
  patientAssignment: { count: vi.fn().mockResolvedValue(1) },
  consultation: { findFirst: vi.fn().mockResolvedValue(null) },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mocks }));
vi.mock("@/lib/guards", () => ({
  requirePageRole: vi.fn().mockResolvedValue({ id: "user-1" }),
}));
vi.mock("@/lib/suggestions", () => ({
  patientSuggestions: vi.fn().mockReturnValue([]),
}));
vi.mock("@/components/shared/suggestions-card", () => ({
  SuggestionsCard: () => null,
}));

import PatientDashboard from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.patient.findUnique.mockResolvedValue({
    id: "patient-1",
    firstName: "Amina",
    lastName: "Sample",
    dateOfBirth: null,
    bloodGroup: "O+",
    gender: null,
  });
  mocks.appointment.findMany.mockResolvedValue([{
    id: "appointment-1",
    scheduledAt: new Date("2026-12-21T09:30:00.000Z"),
    mode: "VIDEO",
    doctor: { user: { name: "Dr Sample" }, specialty: "General practice" },
  }]);
  mocks.labResult.findMany.mockResolvedValue([{
    id: "result-1",
    panelType: "Kidney function",
    status: "VERIFIED",
    testDate: new Date("2026-11-20T09:10:00.000Z"),
    values: [{ id: "value-1" }],
  }]);
  mocks.prescription.findMany.mockResolvedValue([{
    id: "prescription-1",
    issuedAt: new Date("2026-11-20T09:10:00.000Z"),
    items: [{ drugName: "Sample medicine", dose: "5 mg", frequency: "Once daily" }],
  }]);
  mocks.careCase.findMany.mockResolvedValue([]);
  mocks.medicationReminder.findMany.mockResolvedValue([]);
  mocks.admission.findFirst.mockResolvedValue(null);
  mocks.payment.count.mockResolvedValue(0);
  mocks.labResult.count.mockResolvedValue(0);
});

it("presents the patient overview using the patient's available records", async () => {
  const html = renderToStaticMarkup(await PatientDashboard());

  expect(html).toContain("Good morning, Amina");
  expect(html).toContain("Dr Sample");
  expect(html).toContain("Kidney function");
  expect(html).toContain("Sample medicine");
  expect(html).toContain("O+");
  expect(html).not.toContain("128/80");
  expect(html).toContain('href="/patient/find-care"');
  expect(html).toContain('href="/patient/results"');
  expect(html).toContain('href="/patient/results?result=result-1"');
  expect(mocks.labResult.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { patient: { userId: "user-1", deletedAt: null }, status: { not: "REJECTED" } },
  }));
});

it("shows helpful empty states without inventing health records", async () => {
  mocks.patient.findUnique.mockResolvedValue({
    id: "patient-1",
    firstName: "Amina",
    lastName: "Sample",
    dateOfBirth: null,
    bloodGroup: null,
    gender: null,
  });
  mocks.appointment.findMany.mockResolvedValue([]);
  mocks.labResult.findMany.mockResolvedValue([]);
  mocks.prescription.findMany.mockResolvedValue([]);

  const html = renderToStaticMarkup(await PatientDashboard());

  expect(html).toContain("No upcoming appointments");
  expect(html).toContain("No lab results are available yet.");
  expect(html).toContain("No active prescriptions.");
  expect(html).toContain("Not recorded");
});
