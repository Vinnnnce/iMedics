import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const count = vi.fn().mockResolvedValue(0);
  const findMany = vi.fn().mockResolvedValue([]);
  return {
    assignments: vi.fn().mockResolvedValue([{ patient: { id: "p1", firstName: "Sample", lastName: "Patient", caseNumber: "CASE-1" } }]),
    prisma: {
      appointment: { count, findMany }, patientAssignment: { count },
      consultation: { count, findMany }, doctorSchedule: { count }, doctorPortfolioItem: { count },
      criticalResultAlert: { count }, labResult: { findMany }, prescription: { findMany },
      doctorService: { findMany },
    },
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: { ...mocks.prisma, patientAssignment: { ...mocks.prisma.patientAssignment, findMany: mocks.assignments } } }));
vi.mock("@/lib/guards", () => ({
  requirePageRole: vi.fn().mockResolvedValue({ id: "user-1", name: "Dr Patel", avatarUrl: null }),
  getDoctorProfile: vi.fn().mockResolvedValue({ id: "doctor-1", ratingAvg: 0, ratingCount: 0 }),
}));
vi.mock("@/lib/data/ai-review", () => ({ countPendingReview: vi.fn().mockResolvedValue(0) }));
vi.mock("@/lib/data/notifications", () => ({ listUnreadNotifications: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/workspace/data", () => ({ loadWorkspace: vi.fn().mockResolvedValue({ subscription: "active" }) }));
vi.mock("@/lib/suggestions", () => ({ doctorSuggestions: vi.fn().mockReturnValue([]) }));
vi.mock("@/lib/profile-completeness", () => ({ doctorCompleteness: vi.fn().mockReturnValue({}) }));
vi.mock("@/components/shared/profile-completeness-card", () => ({ ProfileCompletenessCard: () => null }));
vi.mock("@/components/shared/notifications-card", () => ({ NotificationsCard: () => null }));
vi.mock("@/components/shared/suggestions-card", () => ({ SuggestionsCard: () => null }));

import DoctorDashboardPage from "./page";

it("renders the reference-style overview and keeps secondary practice details available", async () => {
  const html = renderToStaticMarkup(await DoctorDashboardPage());
  expect(mocks.assignments).toHaveBeenCalledWith(expect.objectContaining({
    where: { doctorId: "doctor-1", status: "ACTIVE", patient: { deletedAt: null } },
    take: 5,
  }));
  expect(mocks.prisma.labResult.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ status: "PENDING" }),
  }));
  expect(html).toContain("Doctor workspace");
  expect(html).toContain("Good morning, Dr Patel");
  expect(html).toContain("Clinical tasks");
  expect(html).toContain("Results to review");
  expect(html).toContain("More workspace details");
  expect(html).toContain('href="/doctor/schedule"');
  expect(html).toContain("Sample Patient");
  expect(html).toContain('href="/patients/p1"');
  expect(html.indexOf("My Patients")).toBeLessThan(html.indexOf("Patient Rating"));
});
