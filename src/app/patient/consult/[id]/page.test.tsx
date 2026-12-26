import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  writeAudit: vi.fn().mockResolvedValue(undefined),
  notFound: vi.fn((): never => { throw new Error("NOT_FOUND"); }),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { consultation: { findFirst: mocks.findFirst } } }));
vi.mock("@/lib/guards", () => ({
  requirePageRole: vi.fn().mockResolvedValue({ id: "user-1", role: "PATIENT" }),
  getPatientProfile: vi.fn().mockResolvedValue({ id: "patient-1", firstName: "Sample", lastName: "Patient", caseNumber: "CASE-1" }),
}));
vi.mock("@/lib/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));

import PatientConsultationDetail from "./page";

const id = "11b0a403-bdf8-4496-a74c-bda6916caf69";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.findFirst.mockResolvedValue({
    id, chiefComplaint: "Follow-up", diagnosis: null, labFindings: null, imagingFindings: null,
    treatmentPlan: "Care plan", recommendations: null, followUpDate: null, finalizedAt: new Date("2026-11-23"),
    doctor: { specialty: "General practice", user: { name: "Dr Example" } },
    appointment: null, prescriptions: [],
  });
});

it("shows only the patient's finalized consultation and records access", async () => {
  const html = renderToStaticMarkup(await PatientConsultationDetail({ params: Promise.resolve({ id }) }));
  expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { id, patientId: "patient-1", status: "FINALIZED", patient: { userId: "user-1", deletedAt: null } },
  }));
  expect(html).toContain("Care plan");
  expect(html).toContain(`/api/consultations/${id}/pdf`);
  expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "CONSULTATION_VIEWED", resourceId: id }));
});

it("returns not found for invalid or inaccessible consultations", async () => {
  await expect(PatientConsultationDetail({ params: Promise.resolve({ id: "invalid" }) })).rejects.toThrow("NOT_FOUND");
  expect(mocks.findFirst).not.toHaveBeenCalled();
  mocks.findFirst.mockResolvedValueOnce(null);
  await expect(PatientConsultationDetail({ params: Promise.resolve({ id }) })).rejects.toThrow("NOT_FOUND");
  expect(mocks.writeAudit).not.toHaveBeenCalled();
});
