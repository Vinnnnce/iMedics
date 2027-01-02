import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

/**
 * The 13 internal team roles against the real admin routes and a real, migrated database.
 * Writes are sent with an empty body: a permitted caller reaches validation (400/404), a blocked one
 * is stopped first (403), so nothing is changed. Enabled with SA_TEST_DATABASE_URL (a *_test database).
 */
const session = vi.hoisted(() => {
  const url = process.env.SA_TEST_DATABASE_URL;
  if (url) {
    if (!new URL(url).pathname.endsWith("_test")) throw new Error("Team role tests require a disposable *_test database");
    process.env.DATABASE_URL = url;
  }
  return { clerkId: null as string | null };
});
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: session.clerkId, sessionClaims: { fva: [0, 0] } }),
  currentUser: async () => null,
  clerkClient: async () => ({ users: { getUserList: async () => ({ data: [], totalCount: 0 }) } }),
}));

import { prisma } from "@/lib/prisma";
import { DashboardPanel } from "@/components/admin/dashboard-panels";
import { panelsFor } from "@/lib/admin/dashboards";
import { getAdminAccess } from "./access";
import { DEFAULT_ROLES, can } from "./permissions";

const ID = "3f1c7b52-3c1b-4a43-9b1e-6c5d3d9f2a10";
const ADMIN = "PLATFORM_ADMIN", OPS = "OPERATIONS_MANAGER", VERIFY = "VERIFICATION_OFFICER", SUPPORT = "CUSTOMER_SUPPORT_OFFICER",
  FINANCE = "FINANCE_ADMIN", MEDICAL = "CLINICAL_GOVERNANCE", DPO = "DATA_PROTECTION_OFFICER", CONTENT = "CONTENT_MARKETING_OFFICER",
  TECH = "TECH_SUPPORT_OFFICER", QA = "QA_OFFICER", ANALYST = "ANALYTICS_ADMIN", TRAINING = "TRAINING_ADMIN";
const STAFF = [ADMIN, OPS, VERIFY, SUPPORT, FINANCE, MEDICAL, DPO, CONTENT, TECH, QA, ANALYST, TRAINING];

/** Who may pass, written out by hand so a change to a role or a route has to be a decision. Super Admin always may. */
const MATRIX: [method: string, route: string, allowed: string[]][] = [
  ["GET", "admin/stats", STAFF],
  ["GET", "admin/users", [ADMIN, OPS, SUPPORT, DPO, TECH, TRAINING]],
  ["PATCH", "admin/users", []],
  ["GET", "admin/providers", [ADMIN, OPS, VERIFY, MEDICAL, QA, TRAINING]],
  ["GET", "admin/doctors/verification", [ADMIN, OPS, VERIFY, MEDICAL, QA, TRAINING]],
  ["GET", "admin/users/[id]/documents", [ADMIN, VERIFY]],
  ["GET", "admin/users/[id]/documents/[docId]", [ADMIN, VERIFY]],
  ["PATCH", "admin/verification", [ADMIN, VERIFY]],
  ["GET", "admin/reviews", [ADMIN, OPS, VERIFY, MEDICAL, QA, TRAINING]],
  ["PATCH", "admin/reviews", [ADMIN, OPS, MEDICAL]],
  ["GET", "admin/profile-reports", [ADMIN, OPS, VERIFY, MEDICAL, QA, TRAINING]],
  ["PATCH", "admin/profile-reports", [ADMIN, OPS, MEDICAL]],
  ["GET", "admin/support/tickets", [ADMIN, OPS, SUPPORT, TECH, QA]],
  ["PATCH", "admin/support/tickets", [ADMIN, OPS, SUPPORT, TECH]],
  ["GET", "admin/metrics/calls", [ADMIN, OPS, SUPPORT, TECH, QA]],
  ["GET", "admin/refunds", [ADMIN, OPS, FINANCE]],
  ["POST", "admin/refunds/[id]", [FINANCE]],
  ["POST", "admin/payments/[id]/refund", [FINANCE]],
  ["GET", "admin/reconciliation", [ADMIN, OPS, FINANCE]],
  ["PATCH", "admin/reconciliation", [FINANCE]],
  ["GET", "admin/commission-rules", [ADMIN, OPS, FINANCE]],
  ["POST", "admin/commission-rules", [FINANCE]],
  ["GET", "admin/subaccounts", [FINANCE]],
  ["PUT", "admin/subaccounts", [FINANCE]],
  ["GET", "admin/facility-plans", [ADMIN, FINANCE]],
  ["POST", "admin/facility-plans", [FINANCE]],
  ["GET", "admin/pricing/plans", [ADMIN, FINANCE]],
  ["POST", "admin/pricing/plans", [FINANCE]],
  ["GET", "admin/reports", [ADMIN, OPS, FINANCE, ANALYST]],
  ["GET", "admin/news", [ADMIN, CONTENT]],
  ["POST", "admin/news", [ADMIN, CONTENT]],
  ["DELETE", "admin/news", [ADMIN, CONTENT]],
  ["POST", "admin/ads", [ADMIN, CONTENT]],
  ["POST", "admin/notices", [ADMIN, CONTENT]],
  ["POST", "admin/media", [ADMIN, CONTENT]],
  ["GET", "admin/website/media", [ADMIN, CONTENT]],
  ["GET", "admin/security-incidents", [DPO]],
  ["GET", "admin/notification-health", [ADMIN, OPS, DPO, TECH, QA]],
  ["GET", "admin/team", [ADMIN]],
  ["GET", "admin/roles", []],
  ["GET", "admin/settings", []],
  ["GET", "admin/control", []],
  ["GET", "workspace/export", [DPO]],
  ["GET", "workspace/experiments", [ADMIN, OPS, FINANCE, ANALYST]],
];
const EXPORTS: [kind: string, allowed: string[]][] = [["users", [ADMIN]], ["payments", [FINANCE]], ["audit", [DPO]]];

describe.skipIf(!process.env.SA_TEST_DATABASE_URL)("internal team roles", () => {
  const tag = randomUUID().slice(0, 8);
  const users: Record<string, string> = {};
  const clerk = (key: string) => `team-${key}-${tag}`;

  async function call(as: string, method: string, route: string, options: { body?: unknown; params?: Record<string, string>; query?: string } = {}) {
    session.clerkId = clerk(as);
    const handlers = await import(/* @vite-ignore */ `@/app/api/${route}/route`);
    const body = method === "GET" ? undefined : JSON.stringify(options.body ?? {});
    const url = `http://localhost:3000/api/${route.replace(/\[\w+\]/g, ID)}${options.query ?? ""}`;
    const request = new Request(url, { method, body, headers: body ? { "content-type": "application/json" } : undefined });
    return handlers[method](request, { params: Promise.resolve({ id: ID, docId: ID, ...options.params }) }) as Promise<Response>;
  }
  const allowedCallers = async (method: string, route: string, options?: Parameters<typeof call>[3]) => {
    const passed: string[] = [];
    for (const key of ["SUPER", ...STAFF, "NO_ROLE", "NO_MEMBERSHIP"]) {
      if ((await call(key, method, route, options)).status !== 403) passed.push(key);
    }
    return passed.sort();
  };

  beforeAll(async () => {
    for (const key of ["SUPER", ...STAFF, "NO_ROLE", "NO_MEMBERSHIP", "ROLE_WITHOUT_GRANT"]) {
      const user = await prisma.user.create({ data: { clerkId: clerk(key), email: `${key.toLowerCase()}-${tag}@team.test`, name: key, role: "ADMIN", status: "ACTIVE", onboardingComplete: true } });
      users[key] = user.id;
      if (key === "SUPER") await prisma.superAdminGrant.create({ data: { userId: user.id, grantedBy: "test", reason: "Team role test grant" } });
      else if (key !== "NO_MEMBERSHIP") await prisma.adminMembership.create({ data: { userId: user.id, title: key, createdById: user.id } });
      const roleKey = STAFF.includes(key) ? key : key === "ROLE_WITHOUT_GRANT" ? "SUPER_ADMIN" : null;
      if (roleKey) {
        const role = await prisma.adminRole.findUniqueOrThrow({ where: { key: roleKey } });
        await prisma.adminRoleAssignment.create({ data: { userId: user.id, roleId: role.id, reason: "Team role test assignment", assignedById: user.id } });
      }
    }
  }, 60_000);
  afterAll(async () => { await prisma.$disconnect(); });

  it("the migrated database holds exactly the catalog's active roles and permissions", async () => {
    const rows = await prisma.adminRole.findMany({ where: { active: true, system: true }, include: { permissions: true } });
    const shape = (roles: { key: string; name: string; permissions: string[] }[]) =>
      Object.fromEntries(roles.map((r) => [r.key, { name: r.name, permissions: [...r.permissions].sort() }]));
    expect(shape(rows.map((r) => ({ ...r, permissions: r.permissions.map((p) => p.permissionKey) })))).toEqual(shape(DEFAULT_ROLES));
  });

  it.each(MATRIX)("%s %s", async (method, route, allowed) => {
    expect(await allowedCallers(method, route)).toEqual(["SUPER", ...allowed].sort());
  }, 60_000);

  it.each(EXPORTS)("exporting %s", async (kind, allowed) => {
    expect(await allowedCallers("GET", "admin/export/[kind]", { params: { kind } })).toEqual(["SUPER", ...allowed].sort());
  }, 60_000);

  it("approving and rejecting an application both belong to verification", async () => {
    for (const body of [{ decision: "APPROVED", checklist: {} }, { decision: "REJECTED", reason: "Blurred licence" }]) {
      expect(await allowedCallers("POST", "admin/verifications/[userId]/decision", { body, params: { userId: ID } })).toEqual(["SUPER", ADMIN, VERIFY].sort());
    }
  }, 60_000);

  it("refunds cannot be made through the workspace by staff outside finance", async () => {
    const body = { action: "refund", paymentId: ID, reason: "A valid review reason", confirm: true };
    expect(await allowedCallers("POST", "workspace/operations", { body })).toEqual(["SUPER", FINANCE].sort());
  }, 60_000);

  it.each(["SUPER", ...STAFF])("%s has a dashboard whose every panel loads", async (key) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: users[key] } });
    const access = (await getAdminAccess(user))!;
    const panels = panelsFor(access);
    expect(panels.length).toBeGreaterThan(0);
    for (const id of panels) {
      const html = renderToStaticMarkup(await DashboardPanel({ id, ctx: { userId: user.id, sees: (section, verb = "VIEW") => can(access.permissions, section, verb) } }));
      expect(html, id).not.toContain("could not be loaded");
      expect(html.length, id).toBeGreaterThan(100);
    }
  }, 60_000);

  it("the Super Admin role without a grant opens nothing", async () => {
    expect((await call("ROLE_WITHOUT_GRANT", "GET", "admin/stats")).status).toBe(403);
    expect((await call("ROLE_WITHOUT_GRANT", "GET", "admin/roles")).status).toBe(403);
  });

  it("a Super Admin can assign a role, and a second assignment is refused", async () => {
    const role = await prisma.adminRole.findUniqueOrThrow({ where: { key: SUPPORT } });
    const body = { action: "ASSIGN_ROLE", userId: users.NO_ROLE, roleId: role.id, reason: "Joining the support desk" };
    expect((await call("SUPER", "POST", "admin/roles", { body })).status).toBe(201);
    expect((await call("SUPER", "POST", "admin/roles", { body })).status).toBe(409);
    await prisma.adminRoleAssignment.deleteMany({ where: { userId: users.NO_ROLE } });
  });

  it("staff given role permissions still cannot rewrite roles, grant overrides or promote themselves", async () => {
    await prisma.adminPermissionOverride.createMany({
      data: ["VIEW", "CREATE", "EDIT", "ASSIGN", "MANAGE"].map((verb) => ({ userId: users[SUPPORT], permissionKey: `ROLES:${verb}`, effect: "GRANT", reason: "Delegated for the test", createdById: users.SUPER })),
    });
    const support = await prisma.adminRole.findUniqueOrThrow({ where: { key: SUPPORT } });
    const qa = await prisma.adminRole.findUniqueOrThrow({ where: { key: QA } });
    const reason = "Attempted privilege change";
    const attempts = [
      { action: "UPDATE_ROLE", id: support.id, permissions: ["PAYMENTS:APPROVE"] },
      { action: "CREATE_ROLE", key: `X_${tag.toUpperCase()}`, name: "Everything", permissions: ["PAYMENTS:APPROVE"] },
      { action: "CREATE_OVERRIDE", userId: users[SUPPORT], permissionKey: "PAYMENTS:APPROVE", effect: "GRANT", reason },
      { action: "ASSIGN_ROLE", userId: users[SUPPORT], roleId: qa.id, reason },
    ];
    for (const body of attempts) expect((await call(SUPPORT, "POST", "admin/roles", { body })).status, body.action).toBe(403);
    await prisma.adminPermissionOverride.deleteMany({ where: { userId: users[SUPPORT] } });
  });
});
