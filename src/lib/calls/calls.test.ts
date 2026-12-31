import { describe, expect, it } from "vitest";
import { callBlockReason, type CallableAppointment } from "./rules";
import { callMetrics, doctorMissed, type MeasuredCall } from "./metrics";
import { callIdentity, roleFromIdentity } from "./provider";

const start = new Date("2026-01-05T10:00:00Z");
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const appointment: CallableAppointment = { mode: "VIDEO", status: "CONFIRMED", scheduledAt: start, durationMinutes: 30, payment: { status: "SUCCESSFUL" } };

describe("callBlockReason", () => {
  it("allows a confirmed, paid call inside its window", () => {
    expect(callBlockReason(appointment, at(-10))).toBeNull();
    expect(callBlockReason({ ...appointment, payment: null }, at(60))).toBeNull();
  });

  it.each([
    [{ mode: "CHAT" }, 0],
    [{ status: "BOOKED" }, 0],
    [{ payment: { status: "PENDING" } }, 0],
    [{}, -11],
    [{}, 61],
  ] as const)("blocks %o at minute %i", (change, minute) => {
    expect(callBlockReason({ ...appointment, ...change }, at(minute))).not.toBeNull();
  });
});

describe("call identity", () => {
  it("round-trips the role and rejects anything else", () => {
    expect(roleFromIdentity(callIdentity("DOCTOR", "abc"))).toBe("DOCTOR");
    expect(roleFromIdentity("someone")).toBeNull();
  });
});

describe("doctorMissed", () => {
  const call = { scheduledAt: start, completed: false, endedAt: null, paid: true, events: [] };

  it("flags only paid, closed calls the doctor never joined", () => {
    expect(doctorMissed(call, at(60), at(61))).toBe(true);
    expect(doctorMissed(call, at(60), at(59))).toBe(false);
    expect(doctorMissed({ ...call, paid: false }, at(60), at(61))).toBe(false);
    expect(doctorMissed({ ...call, events: [{ type: "JOINED", participant: "DOCTOR", occurredAt: at(1) }] }, at(60), at(61))).toBe(false);
  });
});

describe("callMetrics", () => {
  const event = (type: MeasuredCall["events"][number]["type"], participant: "PATIENT" | "DOCTOR", minute: number) => ({ type, participant, occurredAt: at(minute) });

  it("measures join success, drops, wait time and completion", () => {
    const clean: MeasuredCall = { scheduledAt: start, completed: true, endedAt: at(20), events: [event("JOINED", "PATIENT", 0), event("JOINED", "DOCTOR", 2), event("LEFT", "PATIENT", 20), event("LEFT", "DOCTOR", 20)] };
    const dropped: MeasuredCall = { scheduledAt: start, completed: false, endedAt: null, events: [event("JOINED", "PATIENT", 0), event("JOINED", "DOCTOR", 4), event("LEFT", "PATIENT", 8)] };
    const missed: MeasuredCall = { scheduledAt: start, completed: false, endedAt: null, events: [] };
    expect(callMetrics([clean, dropped, missed])).toEqual({
      scheduled: 3, joinSuccessRate: 2 / 3, dropRate: 1 / 2, waitSecondsMedian: 120, waitSecondsP95: 240, completionRate: 1 / 3,
    });
  });

  it("ignores a guest leaving", () => {
    const call: MeasuredCall = { scheduledAt: start, completed: false, endedAt: null, events: [event("JOINED", "PATIENT", 0), event("JOINED", "DOCTOR", 1), { type: "LEFT", participant: null, occurredAt: at(5) }] };
    expect(callMetrics([call]).dropRate).toBe(0);
  });

  it("returns nulls rather than zero when there is nothing to measure", () => {
    expect(callMetrics([])).toMatchObject({ joinSuccessRate: null, dropRate: null, waitSecondsMedian: null });
  });
});
