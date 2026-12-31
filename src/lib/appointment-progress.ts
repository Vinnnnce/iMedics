import type { AppointmentStatus, PaymentStatus } from "@prisma/client";

export interface ProgressStep {
  label: string;
  state: "done" | "current" | "todo";
}

/** Where a booking has got to. Null for bookings that will not go ahead. */
export function appointmentProgress(appointment: { status: AppointmentStatus; payment: { status: PaymentStatus } | null }): ProgressStep[] | null {
  const { status, payment } = appointment;
  if (status === "CANCELLED" || status === "NO_SHOW") return null;

  const accepted = status !== "BOOKED";
  const milestones = [
    { label: "Booked", done: true },
    ...(payment ? [{ label: "Paid", done: payment.status === "SUCCESSFUL" }] : []),
    { label: "Doctor confirmed", done: accepted },
    { label: "Visit done", done: status === "COMPLETED" },
  ];
  const next = milestones.findIndex((step) => !step.done);
  return milestones.map((step, index) => ({ label: step.label, state: step.done ? "done" : index === next ? "current" : "todo" }));
}
