import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requirePageRole: vi.fn(), getAdminAccess: vi.fn(), panel: vi.fn() }));
vi.mock("@/lib/guards", () => ({ requirePageRole: mocks.requirePageRole }));
vi.mock("@/lib/superadmin/access", () => ({ getAdminAccess: mocks.getAdminAccess }));
vi.mock("@/components/admin/dashboard-panels", () => ({ DashboardPanel: mocks.panel, PanelSkeleton: () => null }));

import AdminOverviewPage from "./page";

describe("staff home", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requirePageRole.mockResolvedValue({ id: "u1" });
    mocks.panel.mockImplementation(({ id }: { id: string }) => `[${id}]`);
  });

  it("checks admin verification before anything else", async () => {
    mocks.requirePageRole.mockRejectedValue(new Error("redirect to MFA"));
    await expect(AdminOverviewPage()).rejects.toThrow("redirect to MFA");
    expect(mocks.requirePageRole).toHaveBeenCalledWith("ADMIN");
    expect(mocks.getAdminAccess).not.toHaveBeenCalled();
  });

  it("loads no panel for an account without a team role", async () => {
    mocks.getAdminAccess.mockResolvedValue(null);
    expect(renderToStaticMarkup(await AdminOverviewPage())).toContain("no role yet");
    expect(mocks.panel).not.toHaveBeenCalled();
  });

  it("shows the role's name and its panels", async () => {
    mocks.getAdminAccess.mockResolvedValue({ superAdmin: false, roles: [{ key: "FINANCE_ADMIN", name: "Finance Officer" }], permissions: new Set(["PAYMENTS:VIEW", "ANALYTICS:VIEW"]) });
    const html = renderToStaticMarkup(await AdminOverviewPage());
    expect(html).toContain("Finance Officer");
    expect(html).toContain("[money]");
    expect(html).toContain("[growth]");
    expect(html).not.toContain("[verification]");
  });
});
