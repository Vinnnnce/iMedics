import type { NextRequest } from "next/server";
import type { FacilityStaffRole, LabStaffProfile, User } from "@prisma/client";
import { prisma } from "./prisma";
import { forbidden, notFound } from "./errors";
import { permissionsForRole, FACILITY_PERMISSIONS, type FacilityPermission } from "./facility-staff";
import { assertClinicalPrivilege, filterClinicalPrivileges, REGULATED_PERMISSIONS } from "./organization/privileges";
import { assertRequestPatientScope } from "./organization/patient-scope";
import { activeAppointmentDepartmentIds, effectiveDepartmentAccessLevel, effectiveDepartmentScope } from "./organization/department-scope";
import type { StaffAccessLevel } from "./staff-access";
import { assertPlatformPolicy, enforceRequestPolicy } from "./platform/access";
import { setFacilityContext } from "./rls-context";
import { assertFacilityMayWrite } from "./facility-subscriptions";
import {
  denialCodeForState, facilityIdFromCookieHeader, loadMembershipOverview, membershipDenied, membershipState,
  newCorrelationId, primaryDenial, type MembershipDenialCode,
} from "./facility-membership";

/**
 * Role defaults plus the facility's per-staff permission overrides
 * ({ add: [...], remove: [...] }). Overrides are applied only when the
 * membership's access level is CUSTOM; otherwise role defaults stand.
 * Overriding can only grant permissions the facility admin selected from
 * the known permission catalogue — never invent new ones.
 */
export function effectivePermissions(membership: {
  facilityRole: FacilityStaffRole;
  accessLevel: string;
  permissionOverrides: unknown;
}): readonly FacilityPermission[] {
  if (membership.accessLevel === "NONE") return [];
  const base = permissionsForRole(membership.facilityRole);
  if (membership.accessLevel === "READ_ONLY") return base.filter((p) => p.startsWith("VIEW_"));
  if (membership.accessLevel !== "CUSTOM") return base;
  const raw = membership.permissionOverrides;
  let add: string[] = [];
  let remove: string[] = [];
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as { add?: unknown; remove?: unknown };
    if (Array.isArray(o.add)) add = o.add.filter((x): x is string => typeof x === "string");
    if (Array.isArray(o.remove)) remove = o.remove.filter((x): x is string => typeof x === "string");
  }
  const set = new Set(base);
  for (const p of add) if ((FACILITY_PERMISSIONS as readonly string[]).includes(p)) set.add(p as FacilityPermission);
  for (const p of remove) set.delete(p as FacilityPermission);
  return Array.from(set);
}

export interface FacilityAccess {
  user: User;
  facility: LabStaffProfile;
  /** The caller's membership row id for this facility. Owner memberships are backfilled rows. */
  staffId: string;
  facilityRole: FacilityStaffRole;
  permissions: readonly FacilityPermission[];
  /** null = facility-wide; otherwise department scope derived from access level or active appointment. */
  departmentIds: string[] | null;
}

interface MembershipRow {
  accessStartsAt?: Date | null;
  accessExpiresAt?: Date | null;
  departmentIds?: string[];
  id: string;
  facilityRole: FacilityStaffRole;
  status: string;
  userId: string | null;
  accessLevel: string;
  permissionOverrides: unknown;
  facility: LabStaffProfile;
}

/**
 * Resolve the facility a staff member is acting for. Reads happen on every
 * request — a suspended or terminated membership, or a deactivated user, is
 * rejected immediately even if the Clerk session is still alive.
 *
 * Facility selection is explicit: a user with several active memberships must
 * say which facility (query param `facilityId`, the `x-facility-id` header, or the
 * selection cookie set by POST /api/facility/memberships). Denials carry a stable
 * `code` and a `correlationId` (see facility-membership.ts); a selection is never
 * authority, membership is re-validated on every request.
 */
export async function requireFacilityAccess(
  user: User,
  permission: FacilityPermission | null,
  req?: NextRequest | Request,
  options: { requireVerified?: boolean } = {},
): Promise<FacilityAccess> {
  const correlationId = newCorrelationId();
  const denied = (code: MembershipDenialCode, facilityId?: string | null) => membershipDenied(code, { userId: user.id, facilityId, correlationId });
  if (user.status !== "ACTIVE") throw denied("ACCOUNT_INACTIVE");

  const explicit =
    new URL(req?.url ?? "http://local").searchParams.get("facilityId") ??
    (req instanceof Request ? req.headers.get("x-facility-id") : null) ??
    undefined;
  // A remembered selection (cookie) is only a tie-breaker for users with several active memberships.
  const remembered = req instanceof Request ? facilityIdFromCookieHeader(req.headers.get("cookie")) : undefined;
  const requested = explicit;

  // Every membership the account holds, whatever its state, keyed by the stable internal user id
  // (itself mapped from the Clerk user id). The state decides access; e-mail is never used here.
  const loadMemberships = (): Promise<MembershipRow[]> => prisma.facilityStaff.findMany({
    where: { userId: user.id },
    select: { id: true, facilityRole: true, status: true, userId: true, accessLevel: true, permissionOverrides: true, accessStartsAt: true, accessExpiresAt: true, departmentIds: true, facility: true },
    orderBy: { createdAt: "asc" },
  });
  let rows = await loadMemberships();
  const now = new Date();
  const usable = () => rows.filter((m) => membershipState(m, now) === "ACTIVE");

  // Owners get their OWNER row at registration (and from the integrity migration); this lazy backfill is a safety
  // net for legacy data. It runs only when no usable membership exists or the requested facility is unknown, so
  // ordinary staff requests pay no extra query. It never touches an existing row (a suspended owner stays blocked).
  const requestedMissing = Boolean(requested && !rows.some((m) => m.id === requested || m.facility.id === requested));
  if (usable().length === 0 || requestedMissing) {
    if (await ensureOwnerMembership(user, requestedMissing ? requested : null)) rows = await loadMemberships();
  }

  let membership: MembershipRow | undefined;
  if (requested) {
    const match = rows.find((m) => m.id === requested) ?? rows.find((m) => m.facility.id === requested);
    if (!match) throw denied("NOT_MEMBER_OF_FACILITY", requested);
    const state = membershipState(match, now);
    if (state !== "ACTIVE") throw denied(denialCodeForState(state), match.facility.id);
    membership = match;
  } else {
    const active = usable();
    if (active.length === 0) {
      // Explain precisely why: pending invitation, suspended, revoked, expired, or no membership at all.
      throw denied(primaryDenial(await loadMembershipOverview(user, now)));
    }
    if (active.length === 1) membership = active[0];
    else {
      membership = remembered ? active.find((m) => m.facility.id === remembered) : undefined;
      if (!membership) throw denied("FACILITY_SELECTION_REQUIRED");
    }
  }

  const { facility } = membership;
  if (options.requireVerified !== false && facility.verificationStatus !== "VERIFIED") {
    throw forbidden("This facility is not verified yet");
  }
  const effective = effectivePermissions(membership);
  if (permission && !effective.includes(permission)) {
    throw forbidden("Your role does not allow this action");
  }
  const appointmentDepartmentIds = membership.facilityRole === "DEPARTMENT_HEAD" && membership.accessLevel !== "NONE" && membership.accessLevel !== "LIMITED"
    ? await activeAppointmentDepartmentIds(facility.id, membership.id)
    : [];
  const departmentIds = membership.facilityRole === "DEPARTMENT_HEAD" || membership.accessLevel === "DEPARTMENT"
    ? effectiveDepartmentScope({
      role: membership.facilityRole,
      accessLevel: membership.accessLevel ?? "STANDARD",
      assignedDepartmentIds: membership.departmentIds ?? [],
      appointmentDepartmentIds,
    })
    : null;
  const accessLevel = effectiveDepartmentAccessLevel(membership.facilityRole, membership.accessLevel ?? "STANDARD");
  if (permission) await assertClinicalPrivilege(membership.id, permission);
  if (req) {
    await assertRequestPatientScope({ staffId: membership.id, facilityId: facility.id, accessLevel: accessLevel as StaffAccessLevel, departmentIds: departmentIds ?? [] }, req);
    await enforceRequestPolicy(user, req, facility.id, facility.kind ?? undefined);
    const { moduleForPath } = await import("./platform/policy");
    const featureModule = moduleForPath(new URL(req.url).pathname);
    if (featureModule) await assertPlatformPolicy(user, "FEATURE", featureModule, req.method === "GET" ? "VIEW" : "EDIT", facility.id);
  }

  // From here on this request may only touch this facility's rows (when row-level security is on).
  setFacilityContext(facility.id);

  // After a trial or plan has ended the facility keeps read and export access, and safety-critical
  // work, but cannot create new records until it has a plan (see facility-subscriptions.ts).
  if (req) await assertFacilityMayWrite(facility.id, req.method, new URL(req.url).pathname);

  return {
    user,
    facility,
    staffId: membership.id,
    facilityRole: membership.facilityRole,
    permissions: await filterClinicalPrivileges(membership.id, effective),
    departmentIds,
  };
}

/**
 * A registered facility account is the administrator of its facility. Accounts created before staff
 * memberships existed (or whose membership row was never written) own a LabStaffProfile but have no
 * FacilityStaff row, and every check that reads memberships then answered "not an active staff
 * member". This creates the missing OWNER membership once. It never touches an existing row, so an
 * owner whose membership was deliberately suspended or revoked stays blocked.
 */
export async function ensureOwnerMembership(user: Pick<User, "id" | "email" | "name">, facilityId?: string | null): Promise<boolean> {
  const own = await prisma.labStaffProfile.findUnique({ where: { userId: user.id }, select: { id: true, laboratoryName: true } });
  if (!own || (facilityId && own.id !== facilityId)) return false;
  const existing = await prisma.facilityStaff.findFirst({ where: { userId: user.id, facilityId: own.id }, select: { id: true } });
  if (existing) return false;
  // createMany + skipDuplicates is idempotent: a concurrent request, or a (facility, email) clash with an
  // existing roster row, is a no-op instead of an error. The caller re-reads memberships either way.
  await prisma.facilityStaff.createMany({
    skipDuplicates: true,
    data: [{
      facilityId: own.id, userId: user.id, email: (user.email ?? "").trim().toLowerCase().slice(0, 120), fullName: (user.name || user.email || "Facility owner").slice(0, 120),
      facilityRole: "OWNER", status: "ACTIVE", accessLevel: "FULL", invitationState: "ACCEPTED", acceptedAt: new Date(),
    }],
  });
  return true;
}

/** Facility ids the user has an active membership for (portal switcher). */
export async function activeFacilityIdsForUser(userId: string): Promise<string[]> {
  const rows = await prisma.facilityStaff.findMany({
    where: { userId, status: "ACTIVE" },
    select: { facilityId: true },
  });
  return rows.map((r) => r.facilityId);
}

/** Does this user have any active facility membership (portal access)? */
export async function hasFacilityMembership(userId: string): Promise<boolean> {
  return (await activeFacilityIdsForUser(userId)).length > 0;
}

/**
 * Resolve the facility the user is acting for in the portal. Legacy owners
 * (role LAB_SCIENTIST with their own profile) keep working; invited staff get
 * their (first) active membership's facility. Callers with several
 * memberships should pass an explicit facilityId.
 */
export async function resolveFacilityForPortalUser(user: User, facilityId?: string | null): Promise<LabStaffProfile> {
  if (facilityId) {
    const membership = await prisma.facilityStaff.findFirst({
      where: { userId: user.id, facilityId, status: "ACTIVE" },
      select: { facility: true },
    });
    if (membership) return membership.facility;
    throw forbidden("You are not an active staff member of that facility");
  }
  const own = await prisma.labStaffProfile.findUnique({ where: { userId: user.id } });
  if (own) return own;
  const membership = await prisma.facilityStaff.findFirst({
    where: { userId: user.id, status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { facility: true },
  });
  if (!membership) throw notFound("No facility found for this account");
  return membership.facility;
}

/**
 * The facility a staff booking/action belongs to, for tenant checks:
 * booking → service → facility.
 */
export async function facilityIdForBooking(bookingId: string): Promise<string | null> {
  const row = await prisma.facilityBooking.findUnique({
    where: { id: bookingId },
    select: { service: { select: { facilityId: true } } },
  });
  return row?.service.facilityId ?? null;
}

/** Throws 404 when a record does not belong to the facility (cross-tenant denial). */
export function assertSameFacility(
  recordFacilityId: string | null | undefined,
  facilityId: string,
  what = "Record",
): void {
  if (!recordFacilityId || recordFacilityId !== facilityId) throw notFound(`${what} not found`);
}

/**
 * Effective facility permissions for a portal page.
 *
 * Facility owners (the account creator) are linked to their facility through a
 * LabStaffProfile rather than a FacilityStaff membership — treat them as OWNER.
 * Invited staff get the union of their active memberships' role permissions.
 * Used by the /lab pages that check permissions directly instead of going
 * through resolveFacilityAccess (which expects a backfilled owner membership).
 */
export async function resolveFacilityPermissions(
  user: User,
  facilityId: string,
): Promise<{ role: FacilityStaffRole; permissions: readonly FacilityPermission[] }> {
  const own = await prisma.labStaffProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  const memberships = await prisma.facilityStaff.findMany({
    where: { userId: user.id, facilityId, status: "ACTIVE", AND: [
      { OR: [{ accessStartsAt: null }, { accessStartsAt: { lte: new Date() } }] },
      { OR: [{ accessExpiresAt: null }, { accessExpiresAt: { gt: new Date() } }] },
    ] },
    select: { id: true, facilityRole: true, accessLevel: true, permissionOverrides: true },
  });
  const permissions = new Set<FacilityPermission>();
  if (!memberships.length && own?.id === facilityId && !await prisma.facilityStaff.findFirst({ where: { userId: user.id, facilityId }, select: { id: true } })) {
    return { role: "OWNER", permissions: permissionsForRole("OWNER").filter((p) => !REGULATED_PERMISSIONS.includes(p)) };
  }
  for (const membership of memberships) {
    for (const permission of await filterClinicalPrivileges(membership.id, effectivePermissions(membership))) permissions.add(permission);
  }
  return { role: memberships[0]?.facilityRole ?? "FACILITY_MANAGER", permissions: [...permissions] };
}
