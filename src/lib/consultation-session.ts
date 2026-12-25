import type { ConsultationSessionStatus } from "@prisma/client";

export const CONSULTATION_SESSION_TRANSITIONS: Record<ConsultationSessionStatus, readonly ConsultationSessionStatus[]> = {
  NOT_STARTED: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["PAUSED", "COMPLETED", "CANCELLED"],
  PAUSED: ["ACTIVE", "COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransitionConsultationSession(
  from: ConsultationSessionStatus,
  to: ConsultationSessionStatus,
): boolean {
  return CONSULTATION_SESSION_TRANSITIONS[from].includes(to);
}
