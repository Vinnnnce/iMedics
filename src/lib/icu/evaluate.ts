import { prisma } from "../prisma";
import { evaluateRules, numericParameters, type Reading } from "./rules";

/**
 * Re-evaluate approved rules for one ICU admission and persist any new alerts (deduplicated per rule version + admission while open).
 * Called after every observation is recorded. Returns the alerts created.
 */
export async function evaluateAdmissionAlerts(facilityId: string, icuAdmissionId: string, now: Date = new Date()) {
  const admission = await prisma.icuAdmission.findFirst({ where: { id: icuAdmissionId, facilityId, status: { in: ["ACTIVE", "STEP_DOWN_PLANNED"] } }, select: { id: true, unitId: true } });
  if (!admission) return [];
  const rules = await prisma.icuAlertRule.findMany({ where: { facilityId, status: "APPROVED", OR: [{ unitId: null }, { unitId: admission.unitId }] } });
  if (!rules.length) return [];
  const longest = Math.max(60, ...rules.map((r) => r.windowMinutes ?? 0)) * 60_000;
  const obs = await prisma.icuObservation.findMany({ where: { icuAdmissionId, facilityId, recordedAt: { gte: new Date(now.getTime() - longest) } }, select: { recordedAt: true, values: true }, orderBy: { recordedAt: "asc" } });
  const by: Record<string, Reading[]> = {};
  for (const o of obs) for (const [k, v] of Object.entries(numericParameters((o.values ?? {}) as Record<string, unknown>))) (by[k] ??= []).push({ at: o.recordedAt, value: v });
  const fired = evaluateRules(rules, admission.unitId, by, now, icuAdmissionId);
  const created = [];
  for (const f of fired) {
    const open = await prisma.icuAlert.findFirst({ where: { icuAdmissionId, dedupeKey: f.dedupeKey, status: { in: ["OPEN", "ACKNOWLEDGED", "SNOOZED", "ESCALATED"] } }, select: { id: true } });
    if (open) continue;
    created.push(await prisma.icuAlert.create({ data: { facilityId, icuAdmissionId, ruleId: f.ruleId, ruleVersion: f.ruleVersion, severity: f.severity, title: f.title.slice(0, 200), inputs: f.inputs as never, dedupeKey: f.dedupeKey } }));
  }
  return created;
}
