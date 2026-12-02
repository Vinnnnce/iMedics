import { randomUUID } from "node:crypto";
import type { FacilityStaffRole } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError } from "./errors";

/**
 * Facility membership states and access-denial reasons.
 *
 * A user reaches a facility only through a FacilityStaff row whose state resolves to ACTIVE.
 * Every other state maps to one safe, stable code so the UI can offer the right next step
 * (accept an invitation, ask an administrator, pick a facility) instead of one generic message.
 * Codes and correlation ids never contain patient data, tokens or e-mail addresses.
 */

export const MEMBERSHIP_STATES = [
  "INVITED", // invitation issued, not yet accepted
  "ACTIVE", // may act for the facility now
  "ON_LEAVE", // kept on the roster but not acting
  "SUSPENDED", // blocked by the facility
  "REVOKED", // access level NONE: access withdrawn, history retained
  "EXPIRED", // outside its access window
  "ARCHIVED", // terminated or rejected: history only
] as const;
export type MembershipState = (typeof MEMBERSHIP_STATES)[number];

export const MEMBERSHIP_DENIAL_CODES = [
  "NO_MEMBERSHIP",
  "INVITATION_PENDING",
  "MEMBERSHIP_ON_LEAVE",
  "MEMBERSHIP_SUSPENDED",
  "MEMBERSHIP_REVOKED",
  "MEMBERSHIP_OUTSIDE_PERIOD",
  "MEMBERSHIP_ARCHIVED",
  "NOT_MEMBER_OF_FACILITY",
  "FACILITY_SELECTION_REQUIRED",
  "ACCOUNT_INACTIVE",
] as const;
export type MembershipDenialCode = (typeof MEMBERSHIP_DENIAL_CODES)[number];

/** Cookie that remembers which facility a multi-facility user is acting for. Selection only, never authority. */
export const FACILITY_SELECTION_COOKIE = "m1905_facility";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MembershipRowLike {
  status: string;
  accessLevel: string;
  accessStartsAt?: Date | null;
  accessExpiresAt?: Date | null;
}

/** Pure: the single place that decides what state a membership row is in. */
export function membershipState(row: MembershipRowLike, now: Date = new Date()): MembershipState {
  if (row.status === "INVITED") return "INVITED";
  if (row.status === "TERMINATED") return "ARCHIVED";
  if (row.status === "SUSPENDED") return "SUSPENDED";
  if (row.accessLevel === "NONE") return "REVOKED";
  if (row.status === "ON_LEAVE") return "ON_LEAVE";
  if (row.status !== "ACTIVE") return "ARCHIVED";
  if ((row.accessStartsAt && row.accessStartsAt > now) || (row.accessExpiresAt && row.accessExpiresAt <= now)) return "EXPIRED";
  return "ACTIVE";
}

const DENIAL_FOR_STATE: Record<Exclude<MembershipState, "ACTIVE">, MembershipDenialCode> = {
  INVITED: "INVITATION_PENDING",
  ON_LEAVE: "MEMBERSHIP_ON_LEAVE",
  SUSPENDED: "MEMBERSHIP_SUSPENDED",
  REVOKED: "MEMBERSHIP_REVOKED",
  EXPIRED: "MEMBERSHIP_OUTSIDE_PERIOD",
  ARCHIVED: "MEMBERSHIP_ARCHIVED",
};

export function denialCodeForState(state: Exclude<MembershipState, "ACTIVE">): MembershipDenialCode {
  return DENIAL_FOR_STATE[state];
}

/** Messages are written for the signed-in user; they confirm nothing about other facilities. */
const MESSAGES: Record<MembershipDenialCode, { status: number; message: string }> = {
  NO_MEMBERSHIP: { status: 403, message: "You are not an active staff member of any facility" },
  INVITATION_PENDING: { status: 403, message: "You have a pending facility invitation. Open the invitation link from your email to accept it" },
  MEMBERSHIP_ON_LEAVE: { status: 403, message: "Your staff account is not active for this facility" },
  MEMBERSHIP_SUSPENDED: { status: 403, message: "Your staff account is not active for this facility" },
  MEMBERSHIP_REVOKED: { status: 403, message: "Facility access has been revoked" },
  MEMBERSHIP_OUTSIDE_PERIOD: { status: 403, message: "This facility membership is outside its access period" },
  MEMBERSHIP_ARCHIVED: { status: 403, message: "You are not an active staff member of any facility" },
  NOT_MEMBER_OF_FACILITY: { status: 403, message: "You are not a staff member of that facility" },
  FACILITY_SELECTION_REQUIRED: { status: 400, message: "Select a facility to continue" },
  ACCOUNT_INACTIVE: { status: 403, message: "Your account is not active" },
};

export function newCorrelationId(): string {
  return randomUUID().replace(/-/g, "").slice(0, 12);
}

/** Build the ApiError for a denial and log one structured, PHI-free line for support. */
export function membershipDenied(
  code: MembershipDenialCode,
  context: { userId?: string; facilityId?: string | null; correlationId?: string } = {},
): ApiError {
  const correlationId = context.correlationId ?? newCorrelationId();
  const { status, message } = MESSAGES[code];
  console.warn("facility-access-denied", JSON.stringify({ code, correlationId, userId: context.userId ?? null, facilityId: context.facilityId ?? null }));
  return new ApiError(status, message, code, correlationId);
}

/** The facility id carried by the selection cookie, only if it is a well-formed uuid. */
export function facilityIdFromCookieHeader(cookieHeader: string | null | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== FACILITY_SELECTION_COOKIE) continue;
    const value = decodeURIComponent(part.slice(index + 1).trim());
    return UUID_RE.test(value) ? value : undefined;
  }
  return undefined;
}

export interface MembershipSummary {
  staffId: string;
  facilityId: string;
  facilityName: string;
  facilityKind: string | null;
  facilityRole: FacilityStaffRole;
  state: MembershipState;
  verified: boolean;
}

export interface PendingInvitationSummary {
  staffId: string;
  facilityName: string;
  facilityRole: FacilityStaffRole;
  expiresAt: Date | null;
}

export interface MembershipOverview {
  active: MembershipSummary[];
  blocked: MembershipSummary[];
  pendingInvitations: PendingInvitationSummary[];
}

/**
 * Everything the recovery screen and the facility switcher need, in two queries.
 * Pending invitations are matched on the account's e-mail but expose only the facility name and
 * role; the one-time token is hashed in storage and is only ever in the invitation e-mail.
 */
export async function loadMembershipOverview(user: { id: string; email: string }, now: Date = new Date()): Promise<MembershipOverview> {
  const [rows, invitations] = await Promise.all([
    prisma.facilityStaff.findMany({
      where: { userId: user.id },
      select: {
        id: true, facilityId: true, facilityRole: true, status: true, accessLevel: true, accessStartsAt: true, accessExpiresAt: true,
        facility: { select: { laboratoryName: true, kind: true, verificationStatus: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.facilityStaff.findMany({
      where: {
        userId: null,
        email: user.email.trim().toLowerCase(),
        status: "INVITED",
        invitationState: "PENDING_ACCEPTANCE",
        OR: [{ inviteExpiresAt: null }, { inviteExpiresAt: { gt: now } }],
      },
      select: { id: true, facilityRole: true, inviteExpiresAt: true, facility: { select: { laboratoryName: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const summaries: MembershipSummary[] = rows.map((row) => ({
    staffId: row.id,
    facilityId: row.facilityId,
    facilityName: row.facility.laboratoryName ?? "Facility",
    facilityKind: row.facility.kind ?? null,
    facilityRole: row.facilityRole,
    state: membershipState(row, now),
    verified: row.facility.verificationStatus === "VERIFIED",
  }));
  return {
    active: summaries.filter((m) => m.state === "ACTIVE"),
    blocked: summaries.filter((m) => m.state !== "ACTIVE"),
    pendingInvitations: invitations.map((row) => ({
      staffId: row.id,
      facilityName: row.facility.laboratoryName ?? "Facility",
      facilityRole: row.facilityRole,
      expiresAt: row.inviteExpiresAt,
    })),
  };
}

/** Pure: which single denial best explains why a user with this overview has no usable membership. */
export function primaryDenial(overview: Pick<MembershipOverview, "active" | "blocked" | "pendingInvitations">): MembershipDenialCode {
  if (overview.active.length > 0) return "FACILITY_SELECTION_REQUIRED";
  if (overview.pendingInvitations.length > 0) return "INVITATION_PENDING";
  // Most actionable reason first. Archived rows are history only and read as "no membership".
  const order = ["SUSPENDED", "REVOKED", "EXPIRED", "ON_LEAVE"] as const;
  for (const state of order) {
    if (overview.blocked.some((m) => m.state === state)) return denialCodeForState(state);
  }
  return "NO_MEMBERSHIP";
}
