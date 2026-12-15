import type { InvestigationItemStatus } from "@prisma/client";

/**
 * Blueprint FR-007 order lifecycle:
 * requested → accepted → scheduled/collected → in progress → resulted → validated → released → closed.
 *
 * The facility workflow keeps its fine-grained states (see workflow.ts). This module is the single,
 * pure translation from those states to the blueprint stages, so patient, doctor and reporting
 * surfaces all describe an order's progress the same way.
 */
export const LIFECYCLE_STAGES = [
  "REQUESTED",
  "ACCEPTED",
  "SCHEDULED_OR_COLLECTED",
  "IN_PROGRESS",
  "RESULTED",
  "VALIDATED",
  "RELEASED",
  "CLOSED",
] as const;

export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];
export type LifecycleOutcome = LifecycleStage | "CANCELLED" | "ACTION_NEEDED";

const STAGE_BY_STATUS: Record<InvestigationItemStatus, LifecycleOutcome> = {
  REFERRAL_PENDING: "REQUESTED",
  NEW_REQUEST: "REQUESTED",
  AWAITING_SAMPLE: "ACCEPTED",
  AWAITING_APPOINTMENT: "ACCEPTED",
  APPOINTMENT_SCHEDULED: "SCHEDULED_OR_COLLECTED",
  PATIENT_PREPARATION: "SCHEDULED_OR_COLLECTED",
  SAMPLE_COLLECTED: "SCHEDULED_OR_COLLECTED",
  CHECKED_IN: "SCHEDULED_OR_COLLECTED",
  SAMPLE_RECEIVED: "IN_PROGRESS",
  ASSIGNED_TO_SECTION: "IN_PROGRESS",
  PROCESSING: "IN_PROGRESS",
  EXAM_IN_PROGRESS: "IN_PROGRESS",
  ANALYSIS_COMPLETED: "IN_PROGRESS",
  EXAM_COMPLETED: "IN_PROGRESS",
  MEDIA_UPLOADED: "IN_PROGRESS",
  AWAITING_INTERPRETATION: "IN_PROGRESS",
  RESULT_ENTERED: "RESULTED",
  PRELIMINARY_REPORT: "RESULTED",
  AWAITING_VERIFICATION: "RESULTED",
  VERIFIED: "VALIDATED",
  SIGNED: "VALIDATED",
  RELEASED: "RELEASED",
  DELIVERED: "CLOSED",
  // A rejected specimen needs a new sample: surfaced as an action, never silently as progress.
  SAMPLE_REJECTED: "ACTION_NEEDED",
  CANCELLED: "CANCELLED",
};

export function lifecycleStage(status: InvestigationItemStatus): LifecycleOutcome {
  return STAGE_BY_STATUS[status];
}

/** Patient-facing wording: plain language, no internal workflow terms. */
export const PATIENT_STAGE_LABEL: Record<LifecycleOutcome, string> = {
  REQUESTED: "Requested by your doctor",
  ACCEPTED: "Accepted by the laboratory or centre",
  SCHEDULED_OR_COLLECTED: "Appointment booked or sample collected",
  IN_PROGRESS: "Being processed",
  RESULTED: "Result prepared, awaiting checks",
  VALIDATED: "Checked and signed, awaiting release",
  RELEASED: "Result available",
  CLOSED: "Completed",
  CANCELLED: "Cancelled",
  ACTION_NEEDED: "Action needed: a new sample is required",
};

/** 0-based position on the happy path; -1 for branches (cancelled / action needed). */
export function lifecycleIndex(outcome: LifecycleOutcome): number {
  return (LIFECYCLE_STAGES as readonly string[]).indexOf(outcome);
}

/**
 * Order-level stage = the least advanced active item. An order with any item still waiting is not
 * "released" just because another item is. Cancelled items are ignored unless every item is cancelled.
 */
export function orderLifecycle(statuses: readonly InvestigationItemStatus[]): LifecycleOutcome {
  if (statuses.length === 0) return "REQUESTED";
  const outcomes = statuses.map(lifecycleStage);
  const active = outcomes.filter((o) => o !== "CANCELLED");
  if (active.length === 0) return "CANCELLED";
  if (active.includes("ACTION_NEEDED")) return "ACTION_NEEDED";
  return active.reduce((least, o) => (lifecycleIndex(o) < lifecycleIndex(least) ? o : least));
}
