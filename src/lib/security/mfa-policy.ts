import type { User } from "@prisma/client";
import { auth } from "@clerk/nextjs/server";
import { forbidden } from "@/lib/errors";

/** Legacy setting retained so attempts to change the obsolete policy can be rejected. */
export const MFA_POLICY_KEY = "security.mfaPolicy";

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

/** Admin accounts require fresh MFA; all other roles may choose to enroll. */
export async function enforceMfaPolicy(user: User): Promise<void> {
  if (user.role !== "ADMIN") return;
  const session = await auth();
  if (!hasFreshSecondFactor(session?.sessionClaims?.fva)) {
    throw forbidden("Fresh multi-factor authentication is required. Use Verify identity in the administration area, then retry. If necessary, enable a second factor in your account security settings.");
  }
}
