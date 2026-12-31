// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it, vi } from "vitest";
import ImagingPage from "./page";

// These cover the worklist; PACS import makes its own requests.
vi.mock("@/lib/imaging/features", () => ({ pacsImportEnabled: () => false }));

vi.mock("@/components/imaging/dicom-viewer", () => ({
  DicomViewer: () => <div>Study viewer</div>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers a retry instead of leaving the worklist loading after a network failure", async () => {
  const fetchMock = vi.fn()
    .mockRejectedValueOnce(new Error("Network unavailable"))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ studies: [] }) });
  vi.stubGlobal("fetch", fetchMock);
  render(<ImagingPage />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Network unavailable");
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No studies yet.")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("reports a failed study request without clearing the worklist", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ studies: [{ id: "s1", modality: "CT", bodyPart: null, studyDate: null, patientMatch: "VERIFIED", patient: { firstName: "Test", lastName: "Patient", caseNumber: "C1" } }] }),
    })
    .mockRejectedValueOnce(new Error("Network unavailable"));
  vi.stubGlobal("fetch", fetchMock);
  render(<ImagingPage />);

  fireEvent.click(await screen.findByTestId("study-s1"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not open the study");
  expect(screen.getByTestId("study-s1")).toBeTruthy();
});
