// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClinicalWorkspace } from "./clinical-workspace";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(() => Promise.resolve({})) }));
vi.mock("@/lib/api-client", () => ({ apiClient: api }));

const patient = { id: "p1", name: "Ada Obi", caseNumber: "C-1", age: 30, gender: "Female", allergies: [], conditions: [], medications: [] };

describe("ClinicalWorkspace", () => {
  afterEach(cleanup);

  it("resumes the appointment's open session with its call transcript", async () => {
    const sessions = [{ id: "s1", status: "ACTIVE", appointmentId: "a1", soapDraft: { subjective: "Saved note" }, consent: { recording: true, aiProcessing: true }, transcripts: [{ originalText: "Patient: my head hurts", editedText: null }] }];
    api.get.mockImplementation((url: string) => Promise.resolve(url.startsWith("/consultations/sessions") ? { sessions } : { conversations: [], messages: [] }));
    render(<ClinicalWorkspace patient={patient} contacts={[]} consultations={[]} labResults={[]} appointmentId="a1" />);
    await waitFor(() => expect(screen.getAllByDisplayValue("Patient: my head hurts").length).toBeGreaterThan(0));
    expect(screen.getAllByDisplayValue("Saved note").length).toBeGreaterThan(0);
  });
});
