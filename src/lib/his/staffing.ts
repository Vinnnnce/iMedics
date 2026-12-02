/**
 * Nursing roster and assignment rules. Pure functions; the routes load data and call these.
 *
 * Ratios and thresholds are NEVER built in: they come from a StaffingPolicy that the hospital's own manager approves per
 * ward. Without a policy the engine reports "no policy configured" instead of inventing a number, and every alert it
 * raises is a prompt for a qualified manager to review, not a rule of law.
 */

export const SHIFT_KINDS = ["DAY", "EVENING", "NIGHT", "LONG_DAY", "ON_CALL", "OTHER"] as const;
export const SHIFT_STATUSES = ["SCHEDULED", "ACTIVE", "COMPLETED", "CANCELLED", "LEAVE", "TEMP_REASSIGNED"] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** Allowed shift status moves. Terminal states cannot be reopened (create a new shift instead). */
const SHIFT_MOVES: Record<ShiftStatus, readonly ShiftStatus[]> = {
  SCHEDULED: ["ACTIVE", "CANCELLED", "LEAVE", "TEMP_REASSIGNED"],
  ACTIVE: ["COMPLETED", "TEMP_REASSIGNED", "LEAVE"],
  TEMP_REASSIGNED: ["ACTIVE", "COMPLETED", "CANCELLED"],
  LEAVE: [],
  COMPLETED: [],
  CANCELLED: [],
};
export function canMoveShift(from: ShiftStatus, to: ShiftStatus): boolean {
  return SHIFT_MOVES[from]?.includes(to) ?? false;
}

export interface Interval { startsAt: Date; endsAt: Date }
export function overlaps(a: Interval, b: Interval): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

export interface CredentialLike { type: string; verificationStatus: string; expiryDate: Date | null }
/** A nurse needs at least one VERIFIED, unexpired nursing licence (or professional certification) to be rostered for patient care. */
export function credentialProblem(credentials: readonly CredentialLike[], at: Date): string | null {
  const relevant = credentials.filter((c) => c.type === "NURSING_LICENCE" || c.type === "PROFESSIONAL_CERTIFICATION");
  if (!relevant.length) return "No nursing licence on file";
  const valid = relevant.some((c) => c.verificationStatus === "VERIFIED" && (!c.expiryDate || c.expiryDate > at));
  if (valid) return null;
  return relevant.some((c) => c.verificationStatus === "VERIFIED") ? "Nursing licence is expired at the time of the shift" : "Nursing licence is not verified";
}

export interface AssignmentCheckInput {
  nurse: { status: string; facilityRole: string };
  shift: { status: string; startsAt: Date; endsAt: Date; wardId: string | null };
  bedWardId: string | null;
  credentials: readonly CredentialLike[];
  /** The nurse's other ACTIVE assignments on this shift, with acuity (null = not scored). */
  existing: readonly { admissionId: string; acuity: number | null }[];
  admissionId: string;
  acuity: number | null;
  policy: { maxPatientsPerNurse: number; highAcuityThreshold: number | null; maxHighAcuityPerNurse: number | null } | null;
  at: Date;
}
export interface AssignmentCheck { blockers: string[]; warnings: string[] }

/**
 * Blockers stop the assignment; warnings need an explicit, documented override from a ward manager.
 * Competency/acuity/policy limits are warnings because only the manager can weigh them in context.
 */
export function checkAssignment(i: AssignmentCheckInput): AssignmentCheck {
  const blockers: string[] = [];
  const warnings: string[] = [];
  if (i.nurse.status !== "ACTIVE") blockers.push("Nurse is not an active staff member");
  if (!["NURSE", "FACILITY_MANAGER", "DEPARTMENT_HEAD", "OWNER"].includes(i.nurse.facilityRole)) blockers.push("Staff member does not hold a nursing role");
  if (["CANCELLED", "COMPLETED", "LEAVE"].includes(i.shift.status)) blockers.push(`Shift is ${i.shift.status.toLowerCase()}`);
  if (!(i.shift.startsAt <= i.at && i.at < i.shift.endsAt)) warnings.push("Shift is not currently in progress");
  const cred = credentialProblem(i.credentials, i.shift.endsAt);
  if (cred) blockers.push(cred);
  if (i.shift.wardId && i.bedWardId && i.shift.wardId !== i.bedWardId) warnings.push("Patient's bed is in a different ward from the nurse's shift ward");
  if (i.existing.some((e) => e.admissionId === i.admissionId)) blockers.push("Patient is already assigned to this nurse for this shift");
  if (i.policy) {
    const load = i.existing.length + 1;
    if (load > i.policy.maxPatientsPerNurse) warnings.push(`Exceeds the ward's approved maximum of ${i.policy.maxPatientsPerNurse} patients per nurse`);
    if (i.policy.highAcuityThreshold != null && i.policy.maxHighAcuityPerNurse != null && i.acuity != null && i.acuity >= i.policy.highAcuityThreshold) {
      const high = i.existing.filter((e) => e.acuity != null && e.acuity >= i.policy!.highAcuityThreshold!).length + 1;
      if (high > i.policy.maxHighAcuityPerNurse) warnings.push(`Exceeds the ward's approved maximum of ${i.policy.maxHighAcuityPerNurse} high-acuity patients per nurse`);
    }
  }
  return { blockers, warnings };
}

export interface BoardNurse { staffId: string; name: string; shiftId: string; patients: { admissionId: string; acuity: number | null }[] }
export interface BoardInput {
  patients: readonly { admissionId: string; acuity: number | null }[];
  nurses: readonly BoardNurse[];
  policy: { maxPatientsPerNurse: number; minNursesPerShift: number; highAcuityThreshold: number | null; maxHighAcuityPerNurse: number | null } | null;
  overdueTasks: number;
  credentialsExpiringDays?: { staffId: string; name: string; daysLeft: number }[];
}
export interface StaffingAlert { code: string; severity: "INFO" | "REVIEW" | "URGENT"; message: string; subject?: string }

/** Live board maths + review prompts. Every alert says what was compared and against which approved policy value. */
export function staffingBoard(i: BoardInput) {
  const assigned = new Set(i.nurses.flatMap((n) => n.patients.map((p) => p.admissionId)));
  const unassigned = i.patients.filter((p) => !assigned.has(p.admissionId));
  const alerts: StaffingAlert[] = [];
  if (!i.policy) {
    alerts.push({ code: "NO_POLICY", severity: "INFO", message: "No staffing policy is approved for this ward, so ratio checks are off. A ward manager can configure one." });
  } else {
    if (i.nurses.length < i.policy.minNursesPerShift) {
      alerts.push({ code: "BELOW_MIN_NURSES", severity: i.nurses.length === 0 && i.patients.length > 0 ? "URGENT" : "REVIEW", message: `${i.nurses.length} nurse(s) rostered; the approved minimum is ${i.policy.minNursesPerShift}.` });
    }
    for (const n of i.nurses) {
      if (n.patients.length > i.policy.maxPatientsPerNurse) alerts.push({ code: "OVER_MAX_PATIENTS", severity: "REVIEW", subject: n.staffId, message: `${n.name} has ${n.patients.length} patients; the approved maximum is ${i.policy.maxPatientsPerNurse}.` });
      if (i.policy.highAcuityThreshold != null && i.policy.maxHighAcuityPerNurse != null) {
        const high = n.patients.filter((p) => p.acuity != null && p.acuity >= i.policy!.highAcuityThreshold!).length;
        if (high > i.policy.maxHighAcuityPerNurse) alerts.push({ code: "OVER_MAX_HIGH_ACUITY", severity: "REVIEW", subject: n.staffId, message: `${n.name} has ${high} high-acuity patients; the approved maximum is ${i.policy.maxHighAcuityPerNurse}.` });
      }
    }
    const capacity = i.nurses.length * i.policy.maxPatientsPerNurse;
    if (i.patients.length > capacity) alerts.push({ code: "CENSUS_EXCEEDS_CAPACITY", severity: "URGENT", message: `${i.patients.length} patients against a rostered capacity of ${capacity} (${i.nurses.length} × ${i.policy.maxPatientsPerNurse}).` });
  }
  if (unassigned.length) alerts.push({ code: "UNASSIGNED_PATIENTS", severity: "REVIEW", message: `${unassigned.length} patient(s) have no nurse assigned.` });
  if (i.overdueTasks > 0) alerts.push({ code: "OVERDUE_TASKS", severity: "REVIEW", message: `${i.overdueTasks} nursing task(s) are overdue.` });
  for (const c of i.credentialsExpiringDays ?? []) {
    alerts.push({ code: "CREDENTIAL_EXPIRING", severity: c.daysLeft <= 0 ? "URGENT" : "INFO", subject: c.staffId, message: c.daysLeft <= 0 ? `${c.name}'s licence has expired.` : `${c.name}'s licence expires in ${c.daysLeft} day(s).` });
  }
  return {
    census: i.patients.length,
    assignedPatients: assigned.size,
    unassigned: unassigned.map((p) => p.admissionId),
    nurses: i.nurses.map((n) => ({ ...n, load: n.patients.length })),
    alerts,
    advisory: "Alerts are prompts for a qualified manager to review against the hospital's own staffing policy; they are not legal staffing rules.",
  };
}

/** Whole days from `now` to `date` (negative = already past). */
export function daysUntil(date: Date, now: Date): number {
  return Math.floor((date.getTime() - now.getTime()) / 86_400_000);
}
