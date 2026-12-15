import { describe, expect, it } from "vitest";
import {
  CAREGIVER_SCOPES, MAX_OPEN_GRANTS, assertCanAccept, assertCanInvite, assertCanRevoke, effectiveStatus,
  expiryFromDays, filterByScopes, grantAllowsAccess, normalizeEmail, scopeOfEntry, validateScopes,
} from "./rules";

const now = new Date("2026-12-05T10:00:00Z");
const later = new Date("2027-01-05T10:00:00Z");
const earlier = new Date("2026-12-01T10:00:00Z");
const status = (e: unknown) => (e as { status: number }).status;
const fails = (fn: () => unknown, code: number) => { try { fn(); } catch (e) { expect(status(e)).toBe(code); return; } throw new Error(`expected ${code}`); };

describe("scopes", () => {
  it("offers the twelve folders plus prescriptions, and nothing implicit like 'all'", () => {
    expect(CAREGIVER_SCOPES).toHaveLength(13);
    expect(CAREGIVER_SCOPES).toContain("prescriptions");
    expect(CAREGIVER_SCOPES as readonly string[]).not.toContain("all");
  });
  it("requires at least one known scope and de-duplicates", () => {
    expect(validateScopes(["laboratory", "laboratory", "radiology"])).toEqual(["laboratory", "radiology"]);
    fails(() => validateScopes([]), 400);
    fails(() => validateScopes(["laboratory", "everything"]), 400);
  });
  it("prescriptions are their own scope, not 'other'", () => {
    expect(scopeOfEntry({ kind: "prescription", folder: "other" })).toBe("prescriptions");
    expect(scopeOfEntry({ kind: "document", folder: "other" })).toBe("other");
  });
  it("filters entries down to the granted scopes only", () => {
    const entries = [
      { kind: "lab", folder: "laboratory", id: 1 }, { kind: "media", folder: "radiology", id: 2 },
      { kind: "prescription", folder: "other", id: 3 }, { kind: "document", folder: "mortality", id: 4 },
    ];
    expect(filterByScopes(entries, ["laboratory", "prescriptions"]).map((e) => e.id)).toEqual([1, 3]);
    expect(filterByScopes(entries, [])).toEqual([]);
  });
});

describe("expiry", () => {
  it("accepts 1 to 365 whole days only", () => {
    expect(expiryFromDays(30, now).getTime() - now.getTime()).toBe(30 * 86_400_000);
    for (const bad of [0, 366, -1, 1.5]) fails(() => expiryFromDays(bad, now), 400);
  });
  it("treats a grant past its expiry as expired and never lets it view", () => {
    const active = { status: "ACTIVE" as const, expiresAt: later, granteeUserId: "u1" };
    expect(effectiveStatus(active, now)).toBe("ACTIVE");
    expect(grantAllowsAccess(active, now)).toBe(true);
    expect(effectiveStatus({ ...active, expiresAt: earlier }, now)).toBe("EXPIRED");
    expect(grantAllowsAccess({ ...active, expiresAt: earlier }, now)).toBe(false);
    expect(effectiveStatus({ status: "PENDING", expiresAt: earlier }, now)).toBe("EXPIRED");
  });
  it("only an accepted grant with a known grantee can view", () => {
    expect(grantAllowsAccess({ status: "PENDING", expiresAt: later, granteeUserId: null }, now)).toBe(false);
    expect(grantAllowsAccess({ status: "ACTIVE", expiresAt: later, granteeUserId: null }, now)).toBe(false);
    expect(grantAllowsAccess({ status: "REVOKED", expiresAt: later, granteeUserId: "u1" }, now)).toBe(false);
    expect(grantAllowsAccess({ status: "DECLINED", expiresAt: later, granteeUserId: "u1" }, now)).toBe(false);
  });
});

describe("inviting", () => {
  it("normalises addresses", () => expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com"));
  it("refuses self-invitation (any casing) and too many open grants", () => {
    fails(() => assertCanInvite({ patientUserEmail: "a@x.com", granteeEmail: " A@X.com", openGrants: 0 }), 400);
    fails(() => assertCanInvite({ patientUserEmail: "a@x.com", granteeEmail: "b@x.com", openGrants: MAX_OPEN_GRANTS }), 409);
    assertCanInvite({ patientUserEmail: "a@x.com", granteeEmail: "b@x.com", openGrants: MAX_OPEN_GRANTS - 1 });
  });
});

describe("accepting", () => {
  const grant = { status: "PENDING" as const, expiresAt: later, granteeUserId: null, granteeEmail: "carer@x.com", patientUserId: "patient-user" };
  const carer = { id: "carer-user", email: "Carer@X.com", role: "PATIENT" };
  it("accepts the invited address, ignoring case", () => assertCanAccept(grant, carer, now));
  it("refuses a different address, staff accounts, the patient themselves, answered and expired invitations", () => {
    fails(() => assertCanAccept(grant, { ...carer, email: "other@x.com" }, now), 403);
    fails(() => assertCanAccept(grant, { ...carer, role: "DOCTOR" }, now), 403);
    fails(() => assertCanAccept(grant, { ...carer, role: "ADMIN" }, now), 403);
    fails(() => assertCanAccept(grant, { ...carer, id: "patient-user" }, now), 400);
    fails(() => assertCanAccept({ ...grant, status: "ACTIVE" }, carer, now), 409);
    fails(() => assertCanAccept({ ...grant, expiresAt: earlier }, carer, now), 409);
  });
});

describe("revoking", () => {
  it("is possible while pending or active, not after the access has ended", () => {
    assertCanRevoke({ status: "PENDING", expiresAt: later }); assertCanRevoke({ status: "ACTIVE", expiresAt: later });
    fails(() => assertCanRevoke({ status: "REVOKED", expiresAt: later }), 409);
    fails(() => assertCanRevoke({ status: "DECLINED", expiresAt: later }), 409);
  });
});
