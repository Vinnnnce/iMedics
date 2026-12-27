import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findPatient: vi.fn(),
  findResults: vi.fn(),
  notFound: vi.fn((): never => { throw new Error("NOT_FOUND"); }),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { patient: { findFirst: mocks.findPatient }, labResult: { findMany: mocks.findResults } } }));
vi.mock("@/lib/guards", () => ({ requirePageRole: vi.fn().mockResolvedValue({ id: "user-1" }) }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/components/investigations/report-folders", () => ({ InvestigationReportFolders: () => null }));
vi.mock("@/components/shared/file-download", () => ({ FileDownloadButton: ({ fileName }: { fileName: string }) => <span>{fileName}</span> }));

import PatientResultsPage from "./page";

const result = (id: string, panelType: string) => ({
  id, panelType, status: "VERIFIED", testDate: new Date("2026-11-20T00:00:00Z"),
  labName: "Laboratory", analysisCategoryName: "Haematology", interpretation: null, values: [], files: [], aiAnalysis: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findPatient.mockResolvedValue({ id: "patient-1" });
  mocks.findResults.mockResolvedValue([result("one", "First report"), result("two", "Second report")]);
});

it("shows the selected patient result and retains approved summary and downloads", async () => {
  mocks.findResults.mockResolvedValueOnce([
    result("one", "First report"),
    {
      ...result("two", "Second report"),
      values: [{ id: "value-1", name: "Creatinine", value: "0.8", unit: "mg/dL", refLow: 0.6, refHigh: 1.1, flag: "NORMAL" }],
      files: [{ id: "file-1", fileName: "report.pdf" }],
      aiAnalysis: { reviewStatus: "APPROVED", patientView: { title: "Doctor-reviewed summary", body: ["Discuss at follow-up"] } },
    },
  ]);
  const html = renderToStaticMarkup(await PatientResultsPage({ searchParams: Promise.resolve({ result: "two" }) }));
  expect(mocks.findResults).toHaveBeenCalledWith(expect.objectContaining({
    where: { patient: { userId: "user-1", deletedAt: null }, status: { not: "REJECTED" } },
  }));
  expect(html).toMatch(/<a aria-current="true"[^>]*href="\/patient\/results\?result=two"/);
  expect(html).toContain("Creatinine");
  expect(html).toContain("Haematology");
  expect(html).toContain("Doctor-reviewed summary");
  expect(html).toContain("report.pdf");
});

it("does not display unapproved summaries and rejects results outside the patient's list", async () => {
  mocks.findResults.mockResolvedValueOnce([{ ...result("one", "First report"), aiAnalysis: { reviewStatus: "PENDING", patientView: { title: "Private summary" } } }]);
  const html = renderToStaticMarkup(await PatientResultsPage({ searchParams: Promise.resolve({}) }));
  expect(html).not.toContain("Private summary");
  await expect(PatientResultsPage({ searchParams: Promise.resolve({ result: "other-patient-result" }) })).rejects.toThrow("NOT_FOUND");
});

it("shows an empty state when no results exist", async () => {
  mocks.findResults.mockResolvedValueOnce([]);
  const html = renderToStaticMarkup(await PatientResultsPage({ searchParams: Promise.resolve({}) }));
  expect(html).toContain("You have no lab results yet.");
  expect(html).toContain("Your results will appear here when available.");
});
