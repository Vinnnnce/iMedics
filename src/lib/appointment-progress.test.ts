import { describe, expect, it } from "vitest";
import { appointmentProgress } from "./appointment-progress";
import { canReportDelay } from "./appointment-delay";

const states = (steps: ReturnType<typeof appointmentProgress>) => steps?.map((s) => `${s.label}:${s.state}`);

describe("appointment progress", () => {
  it("points at payment first", () =>
    expect(states(appointmentProgress({ status: "BOOKED", payment: { status: "PENDING" } }))).toEqual(["Booked:done", "Paid:current", "Doctor confirmed:todo", "Visit done:todo"]));
  it("skips payment for free bookings", () =>
    expect(states(appointmentProgress({ status: "CONFIRMED", payment: null }))).toEqual(["Booked:done", "Doctor confirmed:done", "Visit done:current"]));
  it("is complete after the visit", () =>
    expect(appointmentProgress({ status: "COMPLETED", payment: null })?.every((s) => s.state === "done")).toBe(true));
  it("shows nothing for cancelled or missed bookings", () => {
    expect(appointmentProgress({ status: "CANCELLED", payment: null })).toBeNull();
    expect(appointmentProgress({ status: "NO_SHOW", payment: null })).toBeNull();
  });
});

describe("delay reporting window", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  it.each([["2026-06-01T15:00:00Z", true], ["2026-06-01T11:00:00Z", true], ["2026-06-01T15:01:00Z", false], ["2026-06-01T10:59:00Z", false]])("%s → %s", (at, allowed) =>
    expect(canReportDelay(new Date(at), now)).toBe(allowed));
});
