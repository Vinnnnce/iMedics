import { FACILITY_PERMISSIONS, FACILITY_PERMISSION_LABEL, permissionsForRole, type FacilityPermission } from "@/lib/facility-staff";
import { effectivePermissions } from "@/lib/facility-auth";

/**
 * Permission simulator and access-review report for facility administrators (blueprint §3: "Provide a
 * permission simulator and access-review reports"). Pure functions over a membership row, so the explanation
 * always matches the rules the system actually enforces (they share `effectivePermissions`).
 */
type Membership = { facilityRole: Parameters<typeof permissionsForRole>[0]; accessLevel: string; permissionOverrides: unknown };

export interface Explanation { allowed: boolean; permission: string; label: string; reason: string }

export function explainPermission(m: Membership, permission: FacilityPermission): Explanation {
  const label = FACILITY_PERMISSION_LABEL[permission] ?? permission;
  const allowed = effectivePermissions(m).includes(permission);
  const roleHas = permissionsForRole(m.facilityRole).includes(permission);
  let reason: string;
  if (m.accessLevel === "NONE") reason = "Access is switched off for this person, so every permission is denied.";
  else if (m.accessLevel === "READ_ONLY") reason = roleHas && permission.startsWith("VIEW_") ? "Allowed: the role grants it and read-only access keeps view permissions." : roleHas ? "Denied: the role grants it, but read-only access allows view permissions only." : "Denied: the role does not grant it.";
  else if (m.accessLevel === "CUSTOM") {
    const o = (m.permissionOverrides && typeof m.permissionOverrides === "object" ? m.permissionOverrides : {}) as { add?: unknown; remove?: unknown };
    const added = Array.isArray(o.add) && o.add.includes(permission);
    const removed = Array.isArray(o.remove) && o.remove.includes(permission);
    reason = removed ? "Denied: a custom override removes it from the role's defaults." : added && !roleHas ? "Allowed: a custom override adds it on top of the role." : roleHas ? "Allowed: the role grants it." : "Denied: neither the role nor a custom override grants it.";
  } else reason = roleHas ? "Allowed: the role grants it." : "Denied: the role does not grant it.";
  return { allowed, permission, label, reason };
}

/** Permissions that move money, manage people or dispense controlled medicines deserve a regular second look. */
export const SENSITIVE_PERMISSIONS: readonly FacilityPermission[] = ["MANAGE_PAYOUTS", "MANAGE_STAFF", "REVIEW_MEDICATIONS", "VIEW_AUDIT"].filter((p): p is FacilityPermission => (FACILITY_PERMISSIONS as readonly string[]).includes(p));

export type ReviewFlag = "DORMANT" | "NEVER_SIGNED_IN" | "ACCESS_EXPIRED" | "ACCESS_EXPIRING" | "CUSTOM_OVERRIDES" | "SENSITIVE_ACCESS" | "INVITE_EXPIRED";

export const FLAG_LABEL: Record<ReviewFlag, string> = {
  DORMANT: "No sign-in for 90 days or more",
  NEVER_SIGNED_IN: "Has never signed in",
  ACCESS_EXPIRED: "Time-limited access has ended",
  ACCESS_EXPIRING: "Time-limited access ends within 30 days",
  CUSTOM_OVERRIDES: "Has custom permission overrides",
  SENSITIVE_ACCESS: "Holds finance, staff, audit or dispensing permissions",
  INVITE_EXPIRED: "Invitation expired without being accepted",
};

export interface ReviewRow extends Membership {
  status: string;
  lastLoginAt: Date | null;
  accessExpiresAt?: Date | null;
  inviteExpiresAt?: Date | null;
  createdAt: Date;
}

const DAY = 86_400_000;

export function reviewFlags(row: ReviewRow, now: Date): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  if (row.status === "INVITED") {
    if (row.inviteExpiresAt && row.inviteExpiresAt <= now) flags.push("INVITE_EXPIRED");
    return flags;
  }
  if (row.status !== "ACTIVE") return flags;
  if (!row.lastLoginAt) { if (now.getTime() - row.createdAt.getTime() > 14 * DAY) flags.push("NEVER_SIGNED_IN"); }
  else if (now.getTime() - row.lastLoginAt.getTime() >= 90 * DAY) flags.push("DORMANT");
  if (row.accessExpiresAt) {
    if (row.accessExpiresAt <= now) flags.push("ACCESS_EXPIRED");
    else if (row.accessExpiresAt.getTime() - now.getTime() <= 30 * DAY) flags.push("ACCESS_EXPIRING");
  }
  if (row.accessLevel === "CUSTOM") flags.push("CUSTOM_OVERRIDES");
  const perms = effectivePermissions(row);
  if (SENSITIVE_PERMISSIONS.some((p) => perms.includes(p))) flags.push("SENSITIVE_ACCESS");
  return flags;
}
