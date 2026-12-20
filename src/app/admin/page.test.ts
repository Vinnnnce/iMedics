import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requirePageRole: vi.fn(), getOverview: vi.fn() }));
vi.mock("@/lib/guards", () => ({ requirePageRole: mocks.requirePageRole }));
vi.mock("@/lib/admin/overview", () => ({ getOverview: mocks.getOverview }));

import AdminOverviewPage from "./page";

describe("administrator overview", () => {
  it("checks admin verification before loading overview data", async () => {
    mocks.requirePageRole.mockRejectedValue(new Error("redirect to MFA"));
    await expect(AdminOverviewPage()).rejects.toThrow("redirect to MFA");
    expect(mocks.requirePageRole).toHaveBeenCalledWith("ADMIN");
    expect(mocks.getOverview).not.toHaveBeenCalled();
  });
});
