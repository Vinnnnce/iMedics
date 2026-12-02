/**
 * Regression tests for facility membership resolution (the "You are not an active staff member of any
 * facility" family of errors): explicit states, safe denial codes, multi-facility selection, owner backfill.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  facilityStaff: { findMany: vi.fn(), createMany: vi.fn(), findFirst: vi.fn() },
  labStaffProfile: { findUnique: vi.fn() },
}));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./organization/privileges", () => ({
  assertClinicalPrivilege: vi.fn().mockResolvedValue(undefined),
  filterClinicalPrivileges: vi.fn(async (_id: string, perms: readonly string[]) => perms),
  REGULATED_PERMISSIONS: [],
}));
vi.mock("./organization/patient-scope", () => ({ assertRequestPatientScope: vi.fn().mockResolvedValue(undefined) }));
vi.mock("./platform/access", () => ({ assertPlatformPolicy: vi.fn().mockResolvedValue(undefined), enforceRequestPolicy: vi.fn().mockResolvedValue(undefined) }));
vi.mock("./platform/policy", () => ({ moduleForPath: () => null }));
vi.mock("./rls-context", () => ({ setFacilityContext: vi.fn() }));
vi.mock("./facility-subscriptions", () => ({ assertFacilityMayWrite: vi.fn().mockResolvedValue(undefined) }));

import { requireFacilityAccess } from "./facility-auth";
import {
  FACILITY_SELECTION_COOKIE, facilityIdFromCookieHeader, membershipDenied, membershipState, primaryDenial,
} from "./facility-membership";
import type { User } from "@prisma/client";

const FAC_A = "11111111-1111-4111-8111-111111111111";
const FAC_B = "22222222-2222-4222-8222-222222222222";
const user = { id: "user-1", email: "Nurse@Example.test", name: "Nurse", status: "ACTIVE" } as unknown as User;

/** Queue results for the by-user-id membership query; the pending-invitation query (userId: null) is answered separately. */
function setMemberships(batches: unknown[][], invitations: unknown[] = []) {
  let call = 0;
  prismaMock.facilityStaff.findMany.mockImplementation(async (args: { where: { userId: string | null } }) => {
    if (args.where.userId === null) return invitations;
    const batch = batches[Math.min(call, batches.length - 1)];
    call += 1;
    return batch;
  });
}

function row(over: Record<string, unknown> = {}) {
  const facilityId = (over.facilityId as string) ?? FAC_A;
  return {
    id: `staff-${facilityId.slice(0, 4)}`, facilityRole: "NURSE", status: "ACTIVE", userId: "user-1", accessLevel: "STANDARD",
    permissionOverrides: {}, accessStartsAt: null, accessExpiresAt: null, departmentIds: [],
    facility: { id: facilityId, userId: "someone-else", laboratoryName: `Facility ${facilityId.slice(0, 4)}`, kind: "HOSPITAL", verificationStatus: "VERIFIED" },
    ...over,
  };
}
const req = (url = "http://x/api/facility/y", cookie?: string) => new Request(url, cookie ? { headers: { cookie } } : undefined);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  prismaMock.labStaffProfile.findUnique.mockResolvedValue(null);
  prismaMock.facilityStaff.findFirst.mockResolvedValue(null);
  prismaMock.facilityStaff.createMany.mockResolvedValue({ count: 1 });
});

describe("membershipState", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  it("maps every stored status to one explicit state", () => {
    expect(membershipState({ status: "ACTIVE", accessLevel: "STANDARD" }, now)).toBe("ACTIVE");
    expect(membershipState({ status: "INVITED", accessLevel: "LIMITED" }, now)).toBe("INVITED");
    expect(membershipState({ status: "SUSPENDED", accessLevel: "FULL" }, now)).toBe("SUSPENDED");
    expect(membershipState({ status: "ON_LEAVE", accessLevel: "FULL" }, now)).toBe("ON_LEAVE");
    expect(membershipState({ status: "TERMINATED", accessLevel: "FULL" }, now)).toBe("ARCHIVED");
    expect(membershipState({ status: "ACTIVE", accessLevel: "NONE" }, now)).toBe("REVOKED");
  });
  it("treats a membership outside its access window as expired, never active", () => {
    expect(membershipState({ status: "ACTIVE", accessLevel: "FULL", accessExpiresAt: new Date("2026-11-01") }, now)).toBe("EXPIRED");
    expect(membershipState({ status: "ACTIVE", accessLevel: "FULL", accessStartsAt: new Date("2026-12-01") }, now)).toBe("EXPIRED");
    expect(membershipState({ status: "ACTIVE", accessLevel: "FULL", accessStartsAt: new Date("2026-11-01"), accessExpiresAt: new Date("2026-12-01") }, now)).toBe("ACTIVE");
  });
});

describe("denial helpers", () => {
  it("builds safe errors with a code and correlation id and no user data", () => {
    const error = membershipDenied("MEMBERSHIP_SUSPENDED", { userId: "user-1" });
    expect(error.status).toBe(403);
    expect(error.code).toBe("MEMBERSHIP_SUSPENDED");
    expect(error.correlationId).toMatch(/^[0-9a-f]{12}$/);
    expect(error.message).not.toContain("user-1");
    const logged = String((console.warn as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][1]);
    expect(logged).not.toMatch(/example\.test|password|token/i);
  });
  it("picks the most actionable reason", () => {
    const empty = { active: [], blocked: [], pendingInvitations: [] };
    expect(primaryDenial(empty)).toBe("NO_MEMBERSHIP");
    expect(primaryDenial({ ...empty, pendingInvitations: [{ staffId: "s", facilityName: "F", facilityRole: "NURSE", expiresAt: null }] })).toBe("INVITATION_PENDING");
    const blocked = (state: string) => ({ staffId: "s", facilityId: FAC_A, facilityName: "F", facilityKind: null, facilityRole: "NURSE" as const, state: state as never, verified: true });
    expect(primaryDenial({ ...empty, blocked: [blocked("SUSPENDED")] })).toBe("MEMBERSHIP_SUSPENDED");
    expect(primaryDenial({ ...empty, blocked: [blocked("REVOKED")] })).toBe("MEMBERSHIP_REVOKED");
    expect(primaryDenial({ ...empty, blocked: [blocked("ARCHIVED")] })).toBe("NO_MEMBERSHIP");
    expect(primaryDenial({ ...empty, active: [blocked("ACTIVE")] })).toBe("FACILITY_SELECTION_REQUIRED");
  });
  it("reads the facility selection cookie only when it is a well-formed uuid", () => {
    expect(facilityIdFromCookieHeader(`a=1; ${FACILITY_SELECTION_COOKIE}=${FAC_A}; b=2`)).toBe(FAC_A);
    expect(facilityIdFromCookieHeader(`${FACILITY_SELECTION_COOKIE}=not-a-uuid`)).toBeUndefined();
    expect(facilityIdFromCookieHeader(null)).toBeUndefined();
  });
});

describe("requireFacilityAccess — membership resolution", () => {
  it("admits an existing active staff member and returns their role permissions", async () => {
    setMemberships([[row()]]);
    const access = await requireFacilityAccess(user, null, req());
    expect(access.facility.id).toBe(FAC_A);
    expect(access.facilityRole).toBe("NURSE");
  });

  it("admits staff right after accepting an invitation (ACTIVE row linked to the stable user id)", async () => {
    setMemberships([[row({ invitationState: "ACCEPTED" })]]);
    await expect(requireFacilityAccess(user, null, req())).resolves.toMatchObject({ staffId: expect.any(String) });
    expect(prismaMock.facilityStaff.findMany.mock.calls[0][0].where).toEqual({ userId: "user-1" });
  });

  it("brand-new user with no membership gets NO_MEMBERSHIP", async () => {
    setMemberships([[]]);
    await expect(requireFacilityAccess(user, null, req())).rejects.toMatchObject({ status: 403, code: "NO_MEMBERSHIP", message: "You are not an active staff member of any facility" });
  });

  it("tells an invited-but-not-accepted user that an invitation is waiting", async () => {
    setMemberships([[]], [{ id: "inv-1", facilityRole: "NURSE", inviteExpiresAt: new Date(Date.now() + 86_400_000), facility: { laboratoryName: "City Hospital" } }]);
    await expect(requireFacilityAccess(user, null, req())).rejects.toMatchObject({ code: "INVITATION_PENDING" });
    const invitationQuery = prismaMock.facilityStaff.findMany.mock.calls.map((c) => c[0]).find((a) => a.where.userId === null);
    expect(invitationQuery.where.email).toBe("nurse@example.test");
    expect(invitationQuery.where.userId).toBeNull();
  });

  it.each([
    ["SUSPENDED", { status: "SUSPENDED" }, "MEMBERSHIP_SUSPENDED"],
    ["revoked (access NONE)", { accessLevel: "NONE" }, "MEMBERSHIP_REVOKED"],
    ["on leave", { status: "ON_LEAVE" }, "MEMBERSHIP_ON_LEAVE"],
    ["expired", { accessExpiresAt: new Date("2020-01-01") }, "MEMBERSHIP_OUTSIDE_PERIOD"],
  ])("blocks a %s membership with a precise code", async (_label, over, code) => {
    const blocked = row(over);
    setMemberships([[blocked]]);
    await expect(requireFacilityAccess(user, null, req())).rejects.toMatchObject({ status: 403 });
    // explicit facility selection names the same reason
    setMemberships([[blocked]]);
    await expect(requireFacilityAccess(user, null, req(`http://x/api?facilityId=${FAC_A}`))).rejects.toMatchObject({ code });
  });

  it("a terminated facility membership never grants access (deleted facilities cascade to no rows)", async () => {
    setMemberships([[row({ status: "TERMINATED" })]]);
    await expect(requireFacilityAccess(user, null, req())).rejects.toMatchObject({ code: "NO_MEMBERSHIP" });
    setMemberships([[]]);
    await expect(requireFacilityAccess(user, null, req())).rejects.toMatchObject({ code: "NO_MEMBERSHIP" });
  });

  it("requires a choice when several memberships are active, and honours the remembered facility", async () => {
    const rows = [row({ facilityId: FAC_A }), row({ facilityId: FAC_B })];
    prismaMock.facilityStaff.findMany.mockResolvedValue(rows);
    await expect(requireFacilityAccess(user, null, req())).rejects.toMatchObject({ status: 400, code: "FACILITY_SELECTION_REQUIRED" });
    const viaCookie = await requireFacilityAccess(user, null, req("http://x/api", `${FACILITY_SELECTION_COOKIE}=${FAC_B}`));
    expect(viaCookie.facility.id).toBe(FAC_B);
    const viaQuery = await requireFacilityAccess(user, null, req(`http://x/api?facilityId=${FAC_A}`, `${FACILITY_SELECTION_COOKIE}=${FAC_B}`));
    expect(viaQuery.facility.id).toBe(FAC_A);
  });

  it("ignores a stale cookie for a facility the user no longer belongs to", async () => {
    setMemberships([[row({ facilityId: FAC_A }), row({ facilityId: FAC_B })]]);
    const stale = "33333333-3333-4333-8333-333333333333";
    await expect(requireFacilityAccess(user, null, req("http://x/api", `${FACILITY_SELECTION_COOKIE}=${stale}`))).rejects.toMatchObject({ code: "FACILITY_SELECTION_REQUIRED" });
  });

  it("never admits a facility the user is not a member of, and never creates an owner row for it", async () => {
    setMemberships([[row({ facilityId: FAC_A })]]);
    prismaMock.labStaffProfile.findUnique.mockResolvedValue({ id: FAC_A, laboratoryName: "A" });
    await expect(requireFacilityAccess(user, null, req(`http://x/api?facilityId=${FAC_B}`))).rejects.toMatchObject({ code: "NOT_MEMBER_OF_FACILITY" });
    expect(prismaMock.facilityStaff.createMany).not.toHaveBeenCalled();
  });

  it("backfills the OWNER membership of a facility owner who has no row, then admits them", async () => {
    prismaMock.labStaffProfile.findUnique.mockResolvedValue({ id: FAC_A, laboratoryName: "Own" });
    const ownerRow = row({ id: "owner-row", facilityRole: "OWNER", accessLevel: "FULL", facility: { id: FAC_A, userId: "user-1", laboratoryName: "Own", kind: "HOSPITAL", verificationStatus: "VERIFIED" } });
    setMemberships([[], [ownerRow]]);
    const access = await requireFacilityAccess(user, null, req());
    expect(access.facilityRole).toBe("OWNER");
    expect(prismaMock.facilityStaff.createMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.facilityStaff.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
  });

  it("does not re-admit a deliberately suspended owner by creating a second row", async () => {
    prismaMock.labStaffProfile.findUnique.mockResolvedValue({ id: FAC_A, laboratoryName: "Own" });
    const suspendedOwner = row({ status: "SUSPENDED", facilityRole: "OWNER", facility: { id: FAC_A, userId: "user-1", laboratoryName: "Own", kind: "HOSPITAL", verificationStatus: "VERIFIED" } });
    setMemberships([[suspendedOwner]]);
    prismaMock.facilityStaff.findFirst.mockResolvedValue({ id: "owner-row" }); // the owner already has a row, whatever its status
    await expect(requireFacilityAccess(user, null, req())).rejects.toMatchObject({ code: "MEMBERSHIP_SUSPENDED" });
    expect(prismaMock.facilityStaff.createMany).not.toHaveBeenCalled();
  });

  it("rejects an inactive account (stale session) before touching memberships", async () => {
    await expect(requireFacilityAccess({ ...user, status: "SUSPENDED" } as User, null, req())).rejects.toMatchObject({ code: "ACCOUNT_INACTIVE" });
    expect(prismaMock.facilityStaff.findMany).not.toHaveBeenCalled();
  });

  it("applies a changed role immediately (permissions come from the current row each request)", async () => {
    setMemberships([[row({ facilityRole: "NURSE" })]]);
    const nurse = await requireFacilityAccess(user, null, req());
    setMemberships([[row({ facilityRole: "FACILITY_MANAGER" })]]);
    const manager = await requireFacilityAccess(user, null, req());
    expect(manager.permissions.length).toBeGreaterThan(nurse.permissions.length);
  });
});
