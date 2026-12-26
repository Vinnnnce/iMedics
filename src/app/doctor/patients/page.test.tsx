import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  requirePageRole: vi.fn(),
  getDoctorProfile: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { patientAssignment: { findMany: mocks.findMany } },
}));
vi.mock("@/lib/guards", () => ({
  requirePageRole: mocks.requirePageRole,
  getDoctorProfile: mocks.getDoctorProfile,
}));
vi.mock("@/lib/format", () => ({
  ageFromDob: vi.fn().mockReturnValue(42),
  formatDate: vi.fn().mockReturnValue("Jan 1, 2025"),
  initials: vi.fn().mockReturnValue("SP"),
}));
vi.mock("@/lib/clinical-workspace", () => ({
  buildClinicalWorkspaceHref: (patientId: string) => `/doctor/workspace/${patientId}`,
}));

import DoctorPatientsPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePageRole.mockResolvedValue({ id: "user-1" });
  mocks.getDoctorProfile.mockResolvedValue({ id: "doctor-1" });
  mocks.findMany.mockResolvedValue([{
    patient: {
      id: "patient-1",
      firstName: "Sample",
      lastName: "Patient",
      caseNumber: "CASE-1",
      dateOfBirth: new Date("1984-01-01"),
    },
    status: "ACTIVE",
    admittedAt: new Date("2025-01-01"),
  }]);
});

it("shows patient details and clinical workspace actions", async () => {
  const html = renderToStaticMarkup(await DoctorPatientsPage());

  expect(html).toContain("Doctor workspace");
  expect(html).toContain("Sample Patient");
  expect(html).toContain("Active");
  expect(html).toContain("Age 42");
  expect(html).toContain('href="/doctor/workspace/patient-1"');
  expect(html).toContain('href="/patients/patient-1"');
});

it("shows a clear empty state and add-patient action", async () => {
  mocks.findMany.mockResolvedValue([]);

  const html = renderToStaticMarkup(await DoctorPatientsPage());

  expect(html).toContain("No patients yet");
  expect(html).toContain("Add your first patient");
  expect(html).toContain('href="/patients/new"');
});
