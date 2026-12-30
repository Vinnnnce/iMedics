import type { AppointmentMode, AppointmentStatus, PaymentStatus } from "@prisma/client";

export const JOIN_EARLY_MINUTES = 10;
export const JOIN_LATE_MINUTES = 30;

export interface CallableAppointment {
  mode: AppointmentMode;
  status: AppointmentStatus;
  scheduledAt: Date;
  durationMinutes: number;
  payment: { status: PaymentStatus } | null;
}

export function callWindow(a: Pick<CallableAppointment, "scheduledAt" | "durationMinutes">) {
  const start = a.scheduledAt.getTime();
  return {
    opensAt: new Date(start - JOIN_EARLY_MINUTES * 60_000),
    closesAt: new Date(start + (a.durationMinutes + JOIN_LATE_MINUTES) * 60_000),
  };
}

/** Why the call cannot be joined, or null when it can. */
export function callBlockReason(a: CallableAppointment, now = new Date()): string | null {
  if (a.mode !== "VIDEO") return "This appointment is not a video or audio call";
  if (a.status !== "CONFIRMED" && a.status !== "IN_PROGRESS") return "This appointment is not confirmed";
  if (a.payment && a.payment.status !== "SUCCESSFUL") return "This booking has not been paid for";
  const { opensAt, closesAt } = callWindow(a);
  if (now < opensAt) return `The call opens ${JOIN_EARLY_MINUTES} minutes before the appointment`;
  if (now > closesAt) return "The call window for this appointment has closed";
  return null;
}
