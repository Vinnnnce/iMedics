// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FacilityTemplateManager } from "./facility-template-manager";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("validates scaffold JSON, saves and reloads the template list", async () => {
  const template = { id: "t1", name: "Test template", kind: "LAB_REPORT", content: "{}", updatedAt: "2026-01-01", createdBy: "Test" };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ templates: [template] }) });
  vi.stubGlobal("fetch", fetchMock);
  render(<FacilityTemplateManager templates={[]} />);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Test template" } });
  fireEvent.change(screen.getByLabelText("Scaffold fields (JSON)"), { target: { value: "invalid" } });
  fireEvent.click(screen.getByRole("button", { name: "Save template" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Scaffold fields (JSON)"), { target: { value: "{}" } });
  fireEvent.click(screen.getByRole("button", { name: "Save template" }));
  expect(await screen.findByText("Test template")).toBeTruthy();
  expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/facility/document-templates", expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Test template", kind: "LAB_REPORT", content: "{}" }) }));
  expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/facility/document-templates");
});

it("deletes only after confirmation and retains the template if the request fails", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
  const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
  render(<FacilityTemplateManager templates={[{ id: "t1", name: "Test template", kind: "LAB_REPORT", content: "{}", updatedAt: "2026-01-01", createdBy: "Test" }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Delete Test template" }));
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Delete Test template" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByText("Test template")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Delete Test template" }));
  await waitFor(() => expect(screen.queryByText("Test template")).toBeNull());
  expect(confirm).toHaveBeenCalledTimes(3);
  expect(fetchMock).toHaveBeenLastCalledWith("/api/facility/document-templates/t1", { method: "DELETE" });
});
