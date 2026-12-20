import type { User } from "@prisma/client";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { forbidden } from "@/lib/errors";

/**
 * Multi-factor authentication policy for privileged roles (blueprint §3 and §11).
 *
 * Super Admin master control already demands a *fresh* second factor (platform/access.ts). This policy
 * extends the requirement to any account role or facility role the platform chooses, stored under the
 * protected platform setting {@link MFA_POLICY_KEY} so only the Super Admin can change it and every
 * change is audited. It ships empty: turn roles on once those users have enrolled a second factor,
 * otherwise they would be locked out until they do.
 */
export const MFA_POLICY_KEY = "security.mfaPolicy";

const policySchema = z.object({
  /** Account roles (`User.role`) that must have verified a second factor this session. */
  requiredRoles: z.array(z.string()).default([]),
  /** Active facility staff roles (e.g. facility owner / administrator) that must do the same. */
  requiredFacilityRoles: z.array(z.string()).default([]),
});
export type MfaPolicy = z.infer<typeof policySchema>;
export const DEFAULT_MFA_POLICY: MfaPolicy = { requiredRoles: [], requiredFacilityRoles: [] };

export function parseMfaPolicy(raw: unknown): MfaPolicy {
  const parsed = policySchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_MFA_POLICY;
}

/** Clerk's `fva` claim is [firstFactorAgeMinutes, secondFactorAgeMinutes]; a negative second age means none verified. */
export function hasVerifiedSecondFactor(fva: unknown): boolean {
  return Array.isArray(fva) && typeof fva[1] === "number" && fva[1] >= 0;
}

/** Fresh second-factor verification for sensitive or privileged mutations. */
export function hasFreshSecondFactor(fva: unknown): boolean {
  return Array.isArray(fva)
    && typeof fva[0] === "number"
    && typeof fva[1] === "number"
    && fva[0] >= 0
    && fva[0] <= 15
    && fva[1] >= 0
    && fva[1] <= 10;
}

export function mfaRequired(policy: MfaPolicy, subject: { role: string; facilityRoles: readonly string[] }): boolean {
  return policy.requiredRoles.includes(subject.role) || subject.facilityRoles.some((r) => policy.requiredFacilityRoles.includes(r));
}

const MFA_SENSITIVE_MUTATION =
  /\/(break-glass|data-requests|sign|signature|approve|review|release|verify|revoke|suspend|terminate|discharge|amend|void|refund|dispense|organization|staff|credentials|roles|team|settings|security-incidents|policies)(\/|$)/i;
const MFA_SENSITIVE_ACTION =
  /\b(sign|approve|finalize|release|verify|revoke|suspend|terminate|discharge|amend|void|refund|dispense|close|resolve|deny|fulfill)\b/i;

export async function requiresSensitiveMfa(req?: Request): Promise<boolean> {
  if (!req) return false;
  const method = req.method.toUpperCase();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return false;
  const path = new URL(req.url).pathname;
  if (path.startsWith("/api/admin/") || MFA_SENSITIVE_MUTATION.test(path)) return true;
  if (req.headers.get("content-type")?.includes("application/json")) {
    const body = await req.clone().json().catch(() => null) as { action?: unknown } | null;
    if (typeof body?.action === "string" && MFA_SENSITIVE_ACTION.test(body.action)) return true;
  }
  return false;
}

const CACHE_MS = 30_000;
let cached: { policy: MfaPolicy; expires: number } | null = null;
export function resetMfaPolicyCache() { cached = null; }

async function loadMfaPolicy(): Promise<MfaPolicy> {
  if (cached && cached.expires > Date.now()) return cached.policy;
  let policy = DEFAULT_MFA_POLICY;
  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: MFA_POLICY_KEY }, select: { value: true } });
    policy = parseMfaPolicy(row?.value);
  } catch {
    // The policy only ever adds a requirement; if it cannot be read the request proceeds on the
    // existing per-route authorization, which does not depend on this setting.
  }
  cached = { policy, expires: Date.now() + CACHE_MS };
  return policy;
}

/** Throws 403 when this account must use MFA and the current session has not verified a second factor. */
export async function enforceMfaPolicy(user: User, req?: Request): Promise<void> {
  const policy = await loadMfaPolicy();
  const sensitive = await requiresSensitiveMfa(req);
  if (policy.requiredRoles.length === 0 && policy.requiredFacilityRoles.length === 0 && !sensitive && user.role !== "ADMIN") return;

  let facilityRoles: string[] = [];
  if (policy.requiredFacilityRoles.length > 0 || sensitive) {
    const memberships = await prisma.facilityStaff.findMany({
      where: {
        userId: user.id,
        status: "ACTIVE",
        ...(policy.requiredFacilityRoles.length > 0
          ? { facilityRole: { in: policy.requiredFacilityRoles as never[] } }
          : {}),
      },
      select: { facilityRole: true },
    });
    facilityRoles = memberships.map((m) => m.facilityRole);
  }
  const requireForPolicy = mfaRequired(policy, { role: user.role, facilityRoles });
  if (!requireForPolicy && !sensitive && user.role !== "ADMIN") return;

  const session = await auth();
  if (!hasFreshSecondFactor(session?.sessionClaims?.fva)) {
    throw forbidden(user.role === "ADMIN"
      ? "Fresh multi-factor authentication is required. Use Verify identity in the administration area, then retry. If necessary, enable a second factor in your account security settings."
      : "Fresh multi-factor authentication is required. Enable a second factor in your account security settings, then sign in again and retry.");
  }
}
