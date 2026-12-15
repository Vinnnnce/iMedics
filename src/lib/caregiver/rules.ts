import { CASE_FILE_FOLDERS, type CaseFileFolderKey } from "@/lib/case-file/folders";
import { badRequest, conflict, forbidden } from "@/lib/errors";

/**
 * Rules for authorised representatives (blueprint §5, FR-013, decision D4). Pure functions: the service
 * persists, the routes authenticate, and these decide.
 *
 * Principles: a relative never receives full access automatically; the patient chooses what is shared and
 * for how long; the relative must prove they hold the invited address; access ends by itself at expiry and
 * can be revoked at any time; platform staff never act as relatives.
 */

/** The twelve case-file folders, plus prescriptions (which patients see under "other"). */
export const CAREGIVER_SCOPES = [...CASE_FILE_FOLDERS.map((f) => f.key), "prescriptions"] as readonly (CaseFileFolderKey | "prescriptions")[];
export type CaregiverScope = (typeof CAREGIVER_SCOPES)[number];

export const MIN_GRANT_DAYS = 1;
export const MAX_GRANT_DAYS = 365;
export const MAX_OPEN_GRANTS = 10;

export function scopeOfEntry(entry: { kind: string; folder: string }): CaregiverScope {
  return entry.kind === "prescription" ? "prescriptions" : (entry.folder as CaseFileFolderKey);
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function validateScopes(scopes: readonly string[]): CaregiverScope[] {
  if (scopes.length === 0) throw badRequest("Choose at least one part of the record to share");
  const unique = [...new Set(scopes)];
  const valid = new Set<string>(CAREGIVER_SCOPES);
  const unknown = unique.filter((s) => !valid.has(s));
  if (unknown.length > 0) throw badRequest(`Unknown record section: ${unknown[0]}`);
  return unique as CaregiverScope[];
}

export function expiryFromDays(days: number, now: Date): Date {
  if (!Number.isInteger(days) || days < MIN_GRANT_DAYS || days > MAX_GRANT_DAYS) {
    throw badRequest(`Access can last between ${MIN_GRANT_DAYS} and ${MAX_GRANT_DAYS} days`);
  }
  return new Date(now.getTime() + days * 86_400_000);
}

export interface GrantState {
  status: "PENDING" | "ACTIVE" | "REVOKED" | "DECLINED";
  expiresAt: Date;
  granteeUserId?: string | null;
}

export type EffectiveStatus = GrantState["status"] | "EXPIRED";

/** What a person should see: a pending or active grant past its expiry is expired, whatever the stored status. */
export function effectiveStatus(grant: GrantState, now: Date): EffectiveStatus {
  if ((grant.status === "PENDING" || grant.status === "ACTIVE") && grant.expiresAt <= now) return "EXPIRED";
  return grant.status;
}

/** True only for an accepted, unexpired, unrevoked grant. This is the single test for "may view". */
export function grantAllowsAccess(grant: GrantState, now: Date): boolean {
  return grant.status === "ACTIVE" && !!grant.granteeUserId && grant.expiresAt > now;
}

export function assertCanInvite(input: { patientUserEmail: string; granteeEmail: string; openGrants: number }) {
  if (normalizeEmail(input.patientUserEmail) === normalizeEmail(input.granteeEmail)) throw badRequest("You cannot invite yourself");
  if (input.openGrants >= MAX_OPEN_GRANTS) throw conflict(`You can share with at most ${MAX_OPEN_GRANTS} people at a time; revoke one first`);
}

export interface AcceptingUser { id: string; email: string; role: string }

export function assertCanAccept(grant: GrantState & { granteeEmail: string; patientUserId: string | null }, user: AcceptingUser, now: Date) {
  if (user.role !== "PATIENT") throw forbidden("Only a patient account can act as an authorised representative");
  if (grant.patientUserId && grant.patientUserId === user.id) throw badRequest("You cannot accept access to your own record");
  if (normalizeEmail(user.email) !== normalizeEmail(grant.granteeEmail)) throw forbidden("This invitation was sent to a different email address");
  if (grant.status !== "PENDING") throw conflict("This invitation has already been answered or withdrawn");
  if (grant.expiresAt <= now) throw conflict("This invitation has expired");
}

export function assertCanRevoke(grant: GrantState) {
  if (grant.status !== "PENDING" && grant.status !== "ACTIVE") throw conflict("This access has already ended");
}

export function filterByScopes<T extends { kind: string; folder: string }>(entries: readonly T[], scopes: readonly string[]): T[] {
  const allowed = new Set(scopes);
  return entries.filter((e) => allowed.has(scopeOfEntry(e)));
}
