import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "@/lib/superadmin/permissions";
import { ROLE_DASHBOARDS, panelsFor } from "./dashboards";

const roleAccess = (...keys: string[]) => ({
  superAdmin: false,
  roles: keys.map((key) => ({ key })),
  permissions: new Set(DEFAULT_ROLES.filter((r) => keys.includes(r.key)).flatMap((r) => r.permissions)),
});

describe("staff dashboards", () => {
  it("gives every built-in role a dashboard it is fully allowed to see", () => {
    for (const { key, permissions } of DEFAULT_ROLES) {
      const access = key === "SUPER_ADMIN" ? { superAdmin: true, roles: [], permissions: new Set(permissions) } : roleAccess(key);
      expect(panelsFor(access), key).toEqual(ROLE_DASHBOARDS[key]);
      expect(ROLE_DASHBOARDS[key].length, key).toBeGreaterThan(0);
    }
  });

  it("joins the dashboards of someone with two roles without repeating a panel", () => {
    expect(panelsFor(roleAccess("QA_OFFICER", "CUSTOMER_SUPPORT_OFFICER"))).toEqual(["calls", "quality", "support"]);
  });

  it("drops a panel when its permission has been taken away", () => {
    const access = roleAccess("DATA_PROTECTION_OFFICER");
    access.permissions.delete("SECURITY:VIEW");
    expect(panelsFor(access)).toEqual(["approvals", "activity"]);
  });

  it("builds a custom role's dashboard from its permissions alone", () => {
    expect(panelsFor({ superAdmin: false, roles: [{ key: "NIGHT_DESK" }], permissions: new Set(["SUPPORT:VIEW"]) })).toEqual(["support", "calls"]);
  });
});
