import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn().mockResolvedValue([]),
  requirePageRole: vi.fn().mockResolvedValue({ id: "user-1" }),
  getDoctorProfile: vi.fn().mockResolvedValue({ id: "doctor-1" }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { appointment: { findMany: mocks.findMany } },
}));
vi.mock("@/lib/guards", () => ({
  requirePageRole: mocks.requirePageRole,
  getDoctorProfile: mocks.getDoctorProfile,
}));

import DoctorBookingRequestsPage from "./page";

it("shows separate empty states for pending requests and confirmed appointments", async () => {
  const html = renderToStaticMarkup(await DoctorBookingRequestsPage());

  expect(html).toContain("Booking Requests");
  expect(html).toContain("Awaiting your reply");
  expect(html).toContain("No pending requests. New booking requests will appear here.");
  expect(html).toContain("Confirmed");
  expect(html).toContain("No confirmed appointments yet.");
});
