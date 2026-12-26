// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FacilityDocumentsTable, type FacilityDocumentRow } from "./facility-documents-table";

const row = (id: string, title: string): FacilityDocumentRow => ({
  id, title, category: "OTHER", issuedOn: null, notes: null, createdAt: "2026-01-01",
  patient: { name: "Test Patient", caseNumber: "C1" }, uploadedBy: "Test", source: "ISSUED",
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("appends the next cursor page and replaces it when a source filter changes", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ documents: [row("d2", "Second document")], nextCursor: null }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ documents: [row("d3", "Shared document")], nextCursor: null }) });
  vi.stubGlobal("fetch", fetchMock);
  render(<FacilityDocumentsTable initialDocuments={[row("d1", "First document")]} initialCursor="d1" />);
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByText("Second document")).toBeTruthy();
  expect(screen.getByText("First document")).toBeTruthy();
  expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/facility/documents?scope=all&cursor=d1");
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();

  fireEvent.change(screen.getByLabelText("Document source"), { target: { value: "shared" } });
  expect(await screen.findByText("Shared document")).toBeTruthy();
  expect(screen.queryByText("First document")).toBeNull();
  expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/facility/documents?scope=shared");
});

it("keeps the existing page and allows retry after a next-page failure", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ documents: [row("d2", "Second document")], nextCursor: null }) });
  vi.stubGlobal("fetch", fetchMock);
  render(<FacilityDocumentsTable initialDocuments={[row("d1", "First document")]} initialCursor="d1" />);
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByText("First document")).toBeTruthy();
  await waitFor(() => expect(screen.getByRole("button", { name: "Load more" })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByText("Second document")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
