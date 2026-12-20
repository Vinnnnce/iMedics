import { describe, expect, it } from "vitest";
import { allowedDoctorReferralActions, canApplyDoctorReferralAction, DOCTOR_REFERRAL_ACTION_STATUS, DOCTOR_REFERRAL_STATUS_LABELS } from "./doctor-referrals";

describe("doctor referral workflow", () => {
  it("lets a pending referral be accepted or declined", () => {
    expect(allowedDoctorReferralActions("PENDING")).toEqual(["ACCEPT", "DECLINE"]);
  });

  it("lets an accepted referral be completed only", () => {
    expect(allowedDoctorReferralActions("ACCEPTED")).toEqual(["FULFILL"]);
  });

  it("treats declined and fulfilled referrals as final", () => {
    expect(allowedDoctorReferralActions("DECLINED")).toEqual([]);
    expect(allowedDoctorReferralActions("FULFILLED")).toEqual([]);
  });

  it("rejects actions that do not match the current status", () => {
    expect(canApplyDoctorReferralAction("PENDING", "FULFILL")).toBe(false);
    expect(canApplyDoctorReferralAction("ACCEPTED", "ACCEPT")).toBe(false);
    expect(canApplyDoctorReferralAction("DECLINED", "ACCEPT")).toBe(false);
    expect(canApplyDoctorReferralAction("ACCEPTED", "FULFILL")).toBe(true);
  });

  it("maps each action to its resulting status and human label", () => {
    expect(DOCTOR_REFERRAL_ACTION_STATUS).toEqual({ ACCEPT: "ACCEPTED", DECLINE: "DECLINED", FULFILL: "FULFILLED" });
    expect(DOCTOR_REFERRAL_STATUS_LABELS.PENDING).toBe("Awaiting response");
    expect(DOCTOR_REFERRAL_STATUS_LABELS.FULFILLED).toBe("Completed");
  });
});
