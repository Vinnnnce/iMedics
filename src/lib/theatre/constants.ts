import type { OperationStatus } from "@prisma/client";

/**
 * Pure operation-theatre rules shared by the server and the browser. Kept free
 * of database imports so client components can use them safely.
 */

export const ACTIVE_OPERATION_STATUSES: OperationStatus[] = [
  "SCHEDULED",
  "CONFIRMED",
  "PATIENT_PREP",
  "IN_THEATRE",
  "IN_PROGRESS",
  "POSTOP_RECOVERY",
];

export const OPERATION_STATUS_LABEL: Record<OperationStatus, string> = {
  SCHEDULED: "Scheduled",
  CONFIRMED: "Confirmed",
  PATIENT_PREP: "Patient preparation",
  IN_THEATRE: "In theatre",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  POSTOP_RECOVERY: "Postoperative recovery",
  CANCELLED: "Cancelled",
  POSTPONED: "Postponed",
};

/** Allowed forward transitions. Completed and cancelled are terminal; a
 * postponed operation is rescheduled explicitly rather than resumed. */
export const STATUS_TRANSITIONS: Record<OperationStatus, OperationStatus[]> = {
  SCHEDULED: ["CONFIRMED", "PATIENT_PREP", "CANCELLED", "POSTPONED"],
  CONFIRMED: ["PATIENT_PREP", "IN_THEATRE", "CANCELLED", "POSTPONED"],
  PATIENT_PREP: ["IN_THEATRE", "CANCELLED", "POSTPONED"],
  IN_THEATRE: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: ["POSTOP_RECOVERY"],
  POSTOP_RECOVERY: [],
  CANCELLED: [],
  POSTPONED: ["SCHEDULED", "CANCELLED"],
};

export function canTransition(from: OperationStatus, to: OperationStatus): boolean {
  return STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

