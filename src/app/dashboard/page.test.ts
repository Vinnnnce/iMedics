import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  redirect: vi.fn((href: string): never => { throw new Error(`REDIRECT:${href}`); }),
}));

vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import DashboardPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
});

it("sends patients to Health Overview after login", async () => {
  mocks.getCurrentUser.mockResolvedValue({ role: "PATIENT" });

  await expect(DashboardPage()).rejects.toThrow("REDIRECT:/patient/dashboard");
});
