import { prisma } from "@/lib/prisma";
import type { OperationStatus } from "@prisma/client";
import { ACTIVE_OPERATION_STATUSES, OPERATION_STATUS_LABEL, STATUS_TRANSITIONS, canTransition } from "./constants";

export { ACTIVE_OPERATION_STATUSES, OPERATION_STATUS_LABEL, STATUS_TRANSITIONS, canTransition };

/**
 * Operation theatre scheduling rules.
 *
 * A conflict is something an authorised scheduler may knowingly accept with a
 * recorded reason (two operations sharing a room, a surgeon double-booked).
 * A safety blocker is something no override may bypass: missing consent, an
 * uncleared preoperative assessment, or an unconfirmed blood plan for a case
 * that needs transfusion.
 */

export interface OverlapCandidate {
  id: string;
  operationNumber: string;
  name: string;
  theatreId: string | null;
  theatreName: string | null;
  scheduledStart: Date;
  expectedEnd: Date;
  staffIds: string[];
  equipment: string[];
  urgency: "ELECTIVE" | "EMERGENCY";
}

export interface ConflictInput {
  theatreId: string | null;
  start: Date;
  end: Date;
  staffIds: string[];
  equipment?: string[];
  excludeOperationId?: string;
  candidates: OverlapCandidate[];
}

export type ConflictType = "ROOM" | "SURGEON" | "ANAESTHETIST" | "NURSE" | "EQUIPMENT" | "OVERLAP";

export interface SchedulingConflict {
  type: ConflictType;
  severity: "WARNING" | "BLOCKER";
  message: string;
  operationId?: string;
  operationNumber?: string;
}

const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) => aStart < bEnd && bStart < aEnd;

export function detectConflicts(input: ConflictInput): SchedulingConflict[] {
  const conflicts: SchedulingConflict[] = [];
  const team = new Set(input.staffIds);
  const equipment = new Set((input.equipment ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean));

  for (const candidate of input.candidates) {
    if (candidate.id === input.excludeOperationId) continue;
    if (!overlaps(input.start, input.end, candidate.scheduledStart, candidate.expectedEnd)) continue;

    if (input.theatreId && candidate.theatreId === input.theatreId) {
      conflicts.push({
        type: "ROOM",
        severity: "WARNING",
        message: `Theatre already has ${candidate.operationNumber} (${candidate.name}) from ${candidate.scheduledStart.toISOString().slice(11, 16)} to ${candidate.expectedEnd.toISOString().slice(11, 16)}.`,
        operationId: candidate.id,
        operationNumber: candidate.operationNumber,
      });
    }

    for (const staffId of candidate.staffIds) {
      if (!team.has(staffId)) continue;
      conflicts.push({
        type: "OVERLAP",
        severity: "WARNING",
        message: `A member of the surgical team is already assigned to ${candidate.operationNumber} (${candidate.name}) at this time.`,
        operationId: candidate.id,
        operationNumber: candidate.operationNumber,
      });
      break;
    }

    if (input.theatreId && candidate.theatreId !== input.theatreId && equipment.size) {
      const shared = candidate.equipment.filter((e) => equipment.has(e.trim().toLowerCase()));
      if (shared.length) {
        conflicts.push({
          type: "EQUIPMENT",
          severity: "WARNING",
          message: `Equipment already reserved for ${candidate.operationNumber}: ${shared.join(", ")}.`,
          operationId: candidate.id,
          operationNumber: candidate.operationNumber,
        });
      }
    }
  }

  // De-duplicate staff overlap warnings per conflicting operation.
  const seen = new Set<string>();
  return conflicts.filter((c) => {
    const key = `${c.type}:${c.operationId ?? ""}:${c.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface SafetyInput {
  consentStatus: string;
  preopAssessmentStatus: string;
  transfusionRequired: boolean;
  bloodBankConfirmed: boolean;
  bloodUnitsRequested: number;
  bloodUnitsCrossmatched: number;
  bloodGroup?: string | null;
  urgency: "ELECTIVE" | "EMERGENCY";
}

/**
 * Patient-safety checks that cannot be overridden. Emergency operations may
 * proceed with consent documented as an emergency exception, but never
 * without a recorded preoperative assessment status.
 */
export function safetyBlockers(input: SafetyInput): string[] {
  const blockers: string[] = [];
  if (input.consentStatus !== "OBTAINED" && input.consentStatus !== "EMERGENCY_EXCEPTION") {
    blockers.push("Surgical consent has not been recorded (or documented as an emergency exception).");
  }
  if (!["CLEARED", "COMPLETED", "FIT"].includes(input.preopAssessmentStatus)) {
    blockers.push("The preoperative assessment has not been cleared.");
  }
  if (input.transfusionRequired) {
    if (!input.bloodGroup) blockers.push("Blood group is required before a transfusion-requiring operation.");
    if (!input.bloodBankConfirmed) blockers.push("The blood bank has not confirmed availability.");
    if (input.bloodUnitsCrossmatched < input.bloodUnitsRequested) {
      blockers.push(`Only ${input.bloodUnitsCrossmatched} of ${input.bloodUnitsRequested} requested units are crossmatched.`);
    }
  }
  return blockers;
}

/** Load overlapping operations for a facility inside a search window. */
export async function loadOverlapCandidates(facilityId: string, start: Date, end: Date): Promise<OverlapCandidate[]> {
  const rows = await prisma.operation.findMany({
    where: {
      facilityId,
      status: { in: ACTIVE_OPERATION_STATUSES },
      scheduledStart: { lt: end },
      expectedEnd: { gt: start },
    },
    select: {
      id: true,
      operationNumber: true,
      name: true,
      theatreId: true,
      theatre: { select: { name: true } },
      scheduledStart: true,
      expectedEnd: true,
      equipment: true,
      urgency: true,
      team: { select: { staffId: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    operationNumber: r.operationNumber,
    name: r.name,
    theatreId: r.theatreId,
    theatreName: r.theatre?.name ?? null,
    scheduledStart: r.scheduledStart,
    expectedEnd: r.expectedEnd,
    staffIds: r.team.map((t) => t.staffId),
    equipment: r.equipment,
    urgency: r.urgency,
  }));
}

export function operationReference(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `OT-${y}${m}${d}-${suffix}`;
}
