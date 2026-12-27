import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findCareTeam: vi.fn(),
  findReports: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({
  requirePageRole: vi.fn().mockResolvedValue({ id: "patient-user" }),
  getPatientProfile: vi.fn().mockResolvedValue({ id: "patient-1" }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    patientAssignment: { findMany: mocks.findCareTeam },
    consultation: { findMany: mocks.findReports },
  },
}));
vi.mock("@/components/shared/chat-panel", () => ({ ChatPanel: () => null }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));

import PatientConsultPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findCareTeam.mockResolvedValue([]);
  mocks.findReports.mockResolvedValue([]);
});

it("offers chat, call/video, and in-person consultation choices", async () => {
  const html = renderToStaticMarkup(await PatientConsultPage());

  expect(html).toContain("Chat");
  expect(html).toContain("Call / Video");
  expect(html).toContain("In Person");
  expect(html).toContain("/doctors?mode=CHAT");
  expect(html).toContain("/doctors?mode=VIDEO");
  expect(html).toContain("/doctors?mode=IN_PERSON");
});
