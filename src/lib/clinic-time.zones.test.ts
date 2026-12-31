import { expect, it } from "vitest";
import { slotsOnClinicDate, zonedParts } from "./clinic-time";
import { formatDoctorDateTime } from "./format";

// Thursday 09:00-10:00 as the doctor writes it.
const windows = [{ dayOfWeek: 4, startTime: "09:00", endTime: "10:00", slotMinutes: 60, bufferMinutes: 0 }];
const starts = (date: string, zone: string) => slotsOnClinicDate(windows, date, zone).map((s) => s.startsAt.toISOString());

it("keeps Nigeria hours unchanged", () => {
  expect(starts("2026-12-31", "Africa/Lagos")).toEqual(["2026-12-31T08:00:00.000Z"]);
});

it("converts another zone, including daylight saving", () => {
  expect(starts("2026-12-31", "Europe/London")).toEqual(["2026-12-31T09:00:00.000Z"]);
  expect(starts("2026-07-02", "Europe/London")).toEqual(["2026-07-02T08:00:00.000Z"]);
});

it("lists a slot on the Nigeria date it falls on", () => {
  // Thursday 09:00 in Auckland is Wednesday evening in Nigeria.
  expect(starts("2026-12-30", "Pacific/Auckland")).toEqual(["2026-12-30T20:00:00.000Z"]);
  expect(zonedParts(new Date("2026-12-30T20:00:00Z"), "Pacific/Auckland")).toEqual({ dayOfWeek: 4, minutes: 540 });
});

it("shows a doctor abroad both times", () => {
  expect(formatDoctorDateTime("2026-12-31T09:00:00Z", "Europe/London")).toMatch(/10:00 Nigeria · .*09:00 your time/);
});
