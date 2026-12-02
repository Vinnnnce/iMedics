/**
 * ICU decision support. Two hard design rules:
 *  1. No clinical thresholds are built in. A rule exists only because the hospital's clinical governance created it, and it
 *     fires only after a DIFFERENT person approved it (dual control). Nothing here is seeded with "normal ranges".
 *  2. Alerts support clinicians; they never diagnose, order or change care. Each shows the exact readings and rule that fired.
 */
export const COMPARATORS = ["GT", "GTE", "LT", "LTE"] as const;
export type Comparator = (typeof COMPARATORS)[number];
export const RULE_KINDS = ["THRESHOLD", "TREND", "MISSING"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];
export const SEVERITIES = ["INFO", "WARNING", "CRITICAL"] as const;
export type Severity = (typeof SEVERITIES)[number];

export interface RuleLike { id: string; version: number; name: string; kind: string; parameter: string; comparator: string; threshold: number; secondary: number | null; windowMinutes: number | null; severity: string; status: string; snoozeMinutes: number | null; escalateAfterMinutes: number | null; routeRole: string | null; unitId: string | null }
export interface Reading { at: Date; value: number }
export interface FiredAlert { ruleId: string; ruleVersion: number; severity: Severity; title: string; dedupeKey: string; inputs: { parameter: string; readings: { at: string; value: number }[]; rule: string; note: string } }

export const DISCLAIMER = "Decision support only. Review the readings and use clinical judgement.";

const compare = (v: number, c: string, t: number) => (c === "GT" ? v > t : c === "GTE" ? v >= t : c === "LT" ? v < t : v <= t);

/** Rules apply when approved and either hospital-wide or for this admission's unit. */
export const ruleApplies = (rule: Pick<RuleLike, "status" | "unitId">, unitId: string): boolean => rule.status === "APPROVED" && (!rule.unitId || rule.unitId === unitId);

/**
 * Evaluate approved rules for one ICU admission.
 *  THRESHOLD: every reading inside the window (and at least one) breaches. A single spike does not fire a windowed rule.
 *  TREND:     last − first reading over the window moved by ≥ threshold in the rule's direction (GT = rising, LT = falling).
 *  MISSING:   no reading of the parameter within the window (documentation gap), threshold unused.
 */
export function evaluateRules(rules: readonly RuleLike[], unitId: string, readingsByParameter: Readonly<Record<string, readonly Reading[]>>, now: Date, admissionId: string): FiredAlert[] {
  const fired: FiredAlert[] = [];
  for (const rule of rules) {
    if (!ruleApplies(rule, unitId)) continue;
    const all = [...(readingsByParameter[rule.parameter] ?? [])].sort((a, b) => a.at.getTime() - b.at.getTime());
    const window = (rule.windowMinutes ?? 0) * 60_000;
    const inWindow = window ? all.filter((r) => now.getTime() - r.at.getTime() <= window && r.at <= now) : all.slice(-1);
    const describe = `${rule.name} (v${rule.version}): ${rule.parameter} ${rule.kind === "TREND" ? (rule.comparator.startsWith("G") ? "rise" : "fall") + " of" : rule.comparator} ${rule.threshold}${window ? ` over ${rule.windowMinutes} min` : ""}`;
    let hit = false; let used: Reading[] = inWindow;
    if (rule.kind === "MISSING") { hit = window > 0 && inWindow.length === 0; used = all.slice(-1); }
    else if (rule.kind === "TREND") {
      if (inWindow.length >= 2) { const change = inWindow[inWindow.length - 1].value - inWindow[0].value; hit = rule.comparator.startsWith("G") ? change >= rule.threshold : -change >= rule.threshold; used = [inWindow[0], inWindow[inWindow.length - 1]]; }
    } else if (inWindow.length > 0 && (window ? inWindow.length >= 2 || rule.windowMinutes === 0 : true)) {
      hit = inWindow.every((r) => compare(r.value, rule.comparator, rule.threshold));
    }
    if (!hit) continue;
    fired.push({
      ruleId: rule.id, ruleVersion: rule.version, severity: rule.severity as Severity, title: rule.kind === "MISSING" ? `${rule.parameter}: no reading in ${rule.windowMinutes} min` : `${rule.name}`,
      dedupeKey: `${rule.id}:${rule.version}:${admissionId}`,
      inputs: { parameter: rule.parameter, rule: describe, readings: used.map((r) => ({ at: r.at.toISOString(), value: r.value })), note: DISCLAIMER },
    });
  }
  return fired;
}

export type AlertStatus = "OPEN" | "ACKNOWLEDGED" | "SNOOZED" | "ESCALATED" | "RESOLVED" | "FALSE_POSITIVE";
const ALERT_MOVES: Record<AlertStatus, readonly AlertStatus[]> = {
  OPEN: ["ACKNOWLEDGED", "SNOOZED", "ESCALATED", "RESOLVED", "FALSE_POSITIVE"],
  ACKNOWLEDGED: ["SNOOZED", "ESCALATED", "RESOLVED", "FALSE_POSITIVE"],
  SNOOZED: ["OPEN", "ACKNOWLEDGED", "ESCALATED", "RESOLVED", "FALSE_POSITIVE"],
  ESCALATED: ["ACKNOWLEDGED", "RESOLVED", "FALSE_POSITIVE"],
  RESOLVED: [], FALSE_POSITIVE: [],
};
export const canMoveAlert = (from: AlertStatus, to: AlertStatus) => ALERT_MOVES[from]?.includes(to) ?? false;

/** Snooze only where the rule allows it, never for CRITICAL alerts, and never beyond the rule's own limit. */
export function snoozeProblem(rule: Pick<RuleLike, "snoozeMinutes"> | null, severity: string, minutes: number): string | null {
  if (severity === "CRITICAL") return "Critical alerts cannot be snoozed";
  if (!rule || !rule.snoozeMinutes) return "This rule does not allow snoozing";
  return minutes > rule.snoozeMinutes ? `Snooze is limited to ${rule.snoozeMinutes} minutes for this rule` : null;
}

/** An unacknowledged alert past its rule's escalation time must be escalated (alert-fatigue-safe: only once, only if still open). */
export const escalationDue = (alert: { status: string; createdAt: Date }, rule: Pick<RuleLike, "escalateAfterMinutes"> | null, now: Date): boolean =>
  alert.status === "OPEN" && !!rule?.escalateAfterMinutes && now.getTime() - alert.createdAt.getTime() >= rule.escalateAfterMinutes * 60_000;

/** A snoozed alert wakes when its snooze ends. */
export const snoozeExpired = (alert: { status: string; snoozedUntil: Date | null }, now: Date): boolean => alert.status === "SNOOZED" && !!alert.snoozedUntil && alert.snoozedUntil <= now;

/** Dual control: whoever drafted a rule cannot approve it. */
export function approvalProblem(rule: { status: string; createdById: string }, approverId: string): string | null {
  if (rule.status !== "DRAFT") return `Only draft rules can be approved (this one is ${rule.status.toLowerCase()})`;
  return rule.createdById === approverId ? "A different person must approve this rule" : null;
}

// ── care team / admission rules ──
export const CARE_TEAM_ROLES = ["INTENSIVIST", "ANAESTHESIOLOGIST", "CRITICAL_CARE_PHYSICIAN", "ICU_NURSE", "RESPIRATORY_THERAPIST", "PHARMACIST", "OTHER_CLINICIAN"] as const;
export type CareTeamRole = (typeof CARE_TEAM_ROLES)[number];
const PHYSICIAN = new Set(["DOCTOR", "SURGEON", "DEPARTMENT_HEAD"]);
/** Which hospital staff roles may hold which ICU care-team role. */
export function careTeamRoleProblem(role: CareTeamRole, staffRole: string): string | null {
  if (["INTENSIVIST", "ANAESTHESIOLOGIST", "CRITICAL_CARE_PHYSICIAN"].includes(role) && !PHYSICIAN.has(staffRole)) return "This ICU role requires a physician";
  if (role === "ICU_NURSE" && staffRole !== "NURSE") return "This ICU role requires a nurse";
  if (role === "PHARMACIST" && staffRole !== "PHARMACIST") return "This ICU role requires a pharmacist";
  return null;
}

export type IcuAdmissionStatus = "ACTIVE" | "STEP_DOWN_PLANNED" | "DISCHARGED" | "TRANSFERRED" | "DECEASED";
export const ICU_END_STATES: readonly IcuAdmissionStatus[] = ["DISCHARGED", "TRANSFERRED", "DECEASED"];
export function canMoveIcuAdmission(from: IcuAdmissionStatus, to: IcuAdmissionStatus): boolean {
  if (ICU_END_STATES.includes(from)) return false;
  if (from === "ACTIVE") return to === "STEP_DOWN_PLANNED" || ICU_END_STATES.includes(to);
  return to === "ACTIVE" || ICU_END_STATES.includes(to); // STEP_DOWN_PLANNED
}

export const OBSERVATION_KINDS = ["VITALS", "FLUID_IN", "FLUID_OUT", "VENTILATOR", "OXYGEN", "SEDATION", "VASOACTIVE", "LINE", "NUTRITION", "SKIN", "INFECTION", "ROUND", "HANDOVER", "CRITICAL_EVENT", "FAMILY_COMMUNICATION", "CONSENT", "END_OF_LIFE", "NOTE"] as const;
export type ObservationKind = (typeof OBSERVATION_KINDS)[number];

/** Numeric parameters extracted from an entry's values so rules can read them. Non-finite values are dropped, never coerced. */
export function numericParameters(values: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(values)) { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN; if (Number.isFinite(n)) out[k] = n; }
  return out;
}
