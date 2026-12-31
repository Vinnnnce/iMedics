import type { CallEventType, CallParticipantRole } from "@prisma/client";

export const JOIN_GRACE_MINUTES = 10;
export const REJOIN_GRACE_MINUTES = 2;

export interface MeasuredCall {
  scheduledAt: Date;
  completed: boolean;
  endedAt: Date | null;
  events: { type: CallEventType; participant: CallParticipantRole | null; occurredAt: Date }[];
}

const percentile = (sorted: number[], p: number) => (sorted.length ? sorted[Math.ceil(p * sorted.length) - 1] : null);
const rate = (part: number, total: number) => (total ? part / total : null);

/** `calls` must be every confirmed, paid video appointment in the period, joined or not. */
export function callMetrics(calls: MeasuredCall[]) {
  let onTime = 0;
  let connected = 0;
  let dropped = 0;
  const waits: number[] = [];

  for (const call of calls) {
    const events = [...call.events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    const firstJoin = (role: CallParticipantRole) => events.find((e) => e.type === "JOINED" && e.participant === role)?.occurredAt;
    const patient = firstJoin("PATIENT");
    const doctor = firstJoin("DOCTOR");
    if (patient && doctor) {
      connected += 1;
      const deadline = call.scheduledAt.getTime() + JOIN_GRACE_MINUTES * 60_000;
      if (Math.max(patient.getTime(), doctor.getTime()) <= deadline) onTime += 1;
      // A drop is a departure while the call was still open with no quick return.
      const bothAt = Math.max(patient.getTime(), doctor.getTime());
      const roomEndedAt = events.findLast((e) => e.type === "ROOM_ENDED")?.occurredAt;
      const closedAt = (call.endedAt ?? roomEndedAt)?.getTime() ?? Infinity;
      const lastLeft = events.findLast((e) => e.type === "LEFT" && e.participant)?.occurredAt.getTime();
      const hasDrop = events.some((left) => {
        const at = left.occurredAt.getTime();
        // Guests leaving do not count; only the patient and doctor do.
        if (left.type !== "LEFT" || !left.participant || at < bothAt || at >= closedAt) return false;
        const back = events.some((e) => e.type === "JOINED" && e.participant === left.participant && e.occurredAt.getTime() >= at && e.occurredAt.getTime() - at <= REJOIN_GRACE_MINUTES * 60_000);
        // The final departure of a finished consultation is a normal hang-up.
        return !back && !(call.completed && at === lastLeft);
      });
      if (hasDrop) dropped += 1;
    }
    if (patient) {
      const doctorArrived = doctor?.getTime();
      if (doctorArrived !== undefined) waits.push(Math.max(0, (doctorArrived - patient.getTime()) / 1000));
    }
  }
  waits.sort((a, b) => a - b);

  return {
    scheduled: calls.length,
    joinSuccessRate: rate(onTime, calls.length),
    dropRate: rate(dropped, connected),
    waitSecondsMedian: percentile(waits, 0.5),
    waitSecondsP95: percentile(waits, 0.95),
    completionRate: rate(calls.filter((c) => c.completed).length, calls.length),
  };
}

/** A paid call whose window has closed without the doctor ever joining needs a refund decision. */
export function doctorMissed(call: MeasuredCall & { paid: boolean }, windowClosedAt: Date, now = new Date()): boolean {
  return call.paid && !call.completed && now > windowClosedAt && !call.events.some((e) => e.type === "JOINED" && e.participant === "DOCTOR");
}
