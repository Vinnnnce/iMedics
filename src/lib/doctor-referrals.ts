import type { ReferralStatus } from "@prisma/client";

/**
 * Doctor-to-doctor referral workflow. A referral is sent to one verified
 * doctor, who can accept it (joining the patient's care team), decline it, or
 * later mark it fulfilled. Transitions are one-way and enforced server-side.
 */
export type DoctorReferralAction = "ACCEPT" | "DECLINE" | "FULFILL";

export const DOCTOR_REFERRAL_ACTION_STATUS: Record<DoctorReferralAction, ReferralStatus> = {
  ACCEPT: "ACCEPTED",
  DECLINE: "DECLINED",
  FULFILL: "FULFILLED",
};

export const DOCTOR_REFERRAL_STATUS_LABELS: Record<ReferralStatus, string> = {
  PENDING: "Awaiting response",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  FULFILLED: "Completed",
};

/** Which referral actions the recipient may take from the current status. */
export function allowedDoctorReferralActions(status: ReferralStatus): DoctorReferralAction[] {
  switch (status) {
    case "PENDING":
      return ["ACCEPT", "DECLINE"];
    case "ACCEPTED":
      return ["FULFILL"];
    default:
      return [];
  }
}

/** True when the requested action is valid for the current referral status. */
export function canApplyDoctorReferralAction(status: ReferralStatus, action: DoctorReferralAction): boolean {
  return allowedDoctorReferralActions(status).includes(action);
}
