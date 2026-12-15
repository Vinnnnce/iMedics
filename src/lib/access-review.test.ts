import { describe, expect, it } from "vitest";
import { explainPermission, reviewFlags } from "./access-review";

const now = new Date("2026-12-07T10:00:00Z");
const day = 86_400_000;
const m = (over: Record<string, unknown> = {}) => ({ facilityRole: "PHARMACIST" as const, accessLevel: "STANDARD", permissionOverrides: {}, ...over });
const row = (over: Record<string, unknown> = {}) => ({ ...m(), status: "ACTIVE", lastLoginAt: new Date(now.getTime() - day), createdAt: new Date(now.getTime() - 200 * day), ...over });

describe("permission simulator", () => {
  it("agrees with what the system enforces, and says why", () => {
    const a = explainPermission(m(), "REVIEW_MEDICATIONS");
    expect(a).toMatchObject({ allowed: true });
    expect(a.reason).toContain("role grants");
    expect(explainPermission(m(), "MANAGE_PAYOUTS")).toMatchObject({ allowed: false });
  });
  it("explains switched-off and read-only access", () => {
    expect(explainPermission(m({ accessLevel: "NONE" }), "REVIEW_MEDICATIONS")).toMatchObject({ allowed: false });
    expect(explainPermission(m({ accessLevel: "READ_ONLY" }), "REVIEW_MEDICATIONS")).toMatchObject({ allowed: false });
    expect(explainPermission(m({ accessLevel: "READ_ONLY" }), "REVIEW_MEDICATIONS").reason).toContain("read-only");
  });
  it("explains custom additions and removals", () => {
    const add = explainPermission(m({ accessLevel: "CUSTOM", permissionOverrides: { add: ["MANAGE_PAYOUTS"] } }), "MANAGE_PAYOUTS");
    expect(add).toMatchObject({ allowed: true });
    expect(add.reason).toContain("adds it");
    const remove = explainPermission(m({ accessLevel: "CUSTOM", permissionOverrides: { remove: ["REVIEW_MEDICATIONS"] } }), "REVIEW_MEDICATIONS");
    expect(remove).toMatchObject({ allowed: false });
    expect(remove.reason).toContain("removes");
  });
  it("ignores overrides unless access is CUSTOM (as the enforcement does)", () => {
    expect(explainPermission(m({ accessLevel: "STANDARD", permissionOverrides: { add: ["MANAGE_PAYOUTS"] } }), "MANAGE_PAYOUTS").allowed).toBe(false);
  });
});

describe("access review flags", () => {
  it("flags dormant and never-signed-in accounts", () => {
    expect(reviewFlags(row({ lastLoginAt: new Date(now.getTime() - 100 * day) }), now)).toContain("DORMANT");
    expect(reviewFlags(row({ lastLoginAt: null }), now)).toContain("NEVER_SIGNED_IN");
    expect(reviewFlags(row({ lastLoginAt: null, createdAt: new Date(now.getTime() - 3 * day) }), now)).not.toContain("NEVER_SIGNED_IN");
    expect(reviewFlags(row(), now)).not.toContain("DORMANT");
  });
  it("flags time-limited access that has ended or is ending", () => {
    expect(reviewFlags(row({ accessExpiresAt: new Date(now.getTime() - day) }), now)).toContain("ACCESS_EXPIRED");
    expect(reviewFlags(row({ accessExpiresAt: new Date(now.getTime() + 10 * day) }), now)).toContain("ACCESS_EXPIRING");
    expect(reviewFlags(row({ accessExpiresAt: new Date(now.getTime() + 90 * day) }), now)).not.toContain("ACCESS_EXPIRING");
  });
  it("flags custom overrides and sensitive permissions", () => {
    expect(reviewFlags(row({ accessLevel: "CUSTOM" }), now)).toContain("CUSTOM_OVERRIDES");
    expect(reviewFlags(row(), now)).toContain("SENSITIVE_ACCESS"); // pharmacists dispense
    expect(reviewFlags(row({ facilityRole: "RECEPTIONIST" }), now)).not.toContain("SENSITIVE_ACCESS");
  });
  it("only an expired invitation is flagged for people who never joined; suspended people are not reviewed", () => {
    expect(reviewFlags(row({ status: "INVITED", inviteExpiresAt: new Date(now.getTime() - day) }), now)).toEqual(["INVITE_EXPIRED"]);
    expect(reviewFlags(row({ status: "INVITED", inviteExpiresAt: new Date(now.getTime() + day) }), now)).toEqual([]);
    expect(reviewFlags(row({ status: "SUSPENDED" }), now)).toEqual([]);
  });
});
