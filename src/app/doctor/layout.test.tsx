import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePageRole: vi.fn().mockResolvedValue({ id: "doctor-user" }),
  getDoctorProfile: vi.fn().mockResolvedValue({ verificationStatus: "VERIFIED" }),
}));

vi.mock("@/lib/guards", () => mocks);

import DoctorLayout from "./layout";

it("renders doctor content without extra navigation", async () => {
  const html = renderToStaticMarkup(await DoctorLayout({ children: <p>Doctor content</p> }));

  expect(mocks.requirePageRole).toHaveBeenCalledWith("DOCTOR");
  expect(html).toContain("Doctor content");
  expect(html).not.toContain("<aside");
  expect(html).not.toContain("<nav");
});

it("keeps unverified doctors out of the portal", async () => {
  mocks.getDoctorProfile.mockResolvedValueOnce({ verificationStatus: "PENDING" });
  const html = renderToStaticMarkup(await DoctorLayout({ children: <p>Doctor content</p> }));

  expect(html).toContain("Verification required");
  expect(html).not.toContain("Doctor content");
});
