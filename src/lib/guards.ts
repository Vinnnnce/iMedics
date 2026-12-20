import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import type { Role } from "@prisma/client";
import { getCurrentUser } from "./auth";
import { prisma } from "./prisma";
import { hasFreshSecondFactor } from "./security/mfa-policy";

/**
 * Server-side page guard for use in layouts and server pages.
 * Redirects unauthenticated, unregistered, suspended or wrong-role visitors.
 * API routes enforce the same rules independently (see lib/api.ts).
 */
async function requirePageRoleIdentity(...roles: Role[]) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login");
  if (!user.onboardingComplete || user.status === "PENDING") redirect("/auth/callback");
  // "/" shows the account-unavailable notice for blocked users, or their own dashboard otherwise.
  if (user.status === "SUSPENDED" || user.status === "BANNED") redirect("/");
  if (!roles.includes(user.role)) redirect("/");
  return user;
}

export async function requirePageRole(...roles: Role[]) {
  const user = await requirePageRoleIdentity(...roles);
  if (user.role === "ADMIN") {
    const session = await auth();
    if (!hasFreshSecondFactor(session.sessionClaims?.fva)) redirect("/verify-admin-mfa");
  }
  return user;
}

/** Allows administrators to enroll or reverify without creating an MFA redirect loop. */
export function requireAdminMfaSetupPage() {
  return requirePageRoleIdentity("ADMIN");
}

/**
 * Page guard for facility owners and users with an active facility membership.
 * A signed-in user with no usable membership is sent to the recovery screen, which explains why
 * (pending invitation, suspended, revoked, none) and what to do next, instead of the home page.
 */
export async function requireFacilityPortalPage() {
  const user = await requirePageRole("PATIENT", "LAB_SCIENTIST", "DOCTOR");
  if (user.role === "LAB_SCIENTIST") return user;

  const now = new Date();
  const membership = await prisma.facilityStaff.findFirst({
    where: {
      userId: user.id,
      status: "ACTIVE",
      accessLevel: { not: "NONE" },
      AND: [
        { OR: [{ accessStartsAt: null }, { accessStartsAt: { lte: now } }] },
        { OR: [{ accessExpiresAt: null }, { accessExpiresAt: { gt: now } }] },
      ],
    },
    select: { id: true },
  });
  if (!membership) redirect("/access/facility");
  return user;
}

/** The doctor profile for a user id (one query per request). */
export const getDoctorProfile = cache((userId: string) => prisma.doctorProfile.findUnique({ where: { userId } }));

/** The clinical record linked to a patient account (one query per request). */
export const getPatientProfile = cache((userId: string) => prisma.patient.findFirst({ where: { userId, deletedAt: null } }));
