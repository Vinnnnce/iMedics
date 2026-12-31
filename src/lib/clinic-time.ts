/**
 * Medic1905 operates in Nigeria (WAT, UTC+1, no daylight saving), so a fixed offset is exact for
 * clinic time. A doctor elsewhere publishes availability in their own zone; see the functions below.
 */
import { zoneOffsetMs } from "./analytics/periods";

export const CLINIC_TIME_ZONE = "Africa/Lagos";
const CLINIC_UTC_OFFSET_MINUTES = 60;
const MS_PER_MINUTE = 60_000;

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Day of week (0 = Sunday) and minutes since midnight for an instant, in clinic time. */
export function clinicParts(date: Date): { dayOfWeek: number; minutes: number } {
  const local = new Date(date.getTime() + CLINIC_UTC_OFFSET_MINUTES * MS_PER_MINUTE);
  return { dayOfWeek: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** The instant for a clinic-local calendar date ("YYYY-MM-DD") and minutes since midnight. */
export function clinicInstant(date: string, minutes: number): Date {
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d, 0, minutes - CLINIC_UTC_OFFSET_MINUTES));
}

/** Today's calendar date in clinic time, as "YYYY-MM-DD". */
export function clinicToday(): string {
  return new Date(Date.now() + CLINIC_UTC_OFFSET_MINUTES * MS_PER_MINUTE).toISOString().slice(0, 10);
}

/** An instant exactly the given number of calendar days before now. */
export function daysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

/** Day of week and minutes since midnight for an instant, in any time zone. */
export function zonedParts(date: Date, timeZone: string): { dayOfWeek: number; minutes: number } {
  const local = new Date(date.getTime() + zoneOffsetMs(date, timeZone));
  return { dayOfWeek: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** The instant for a local date and minutes since midnight in any time zone. */
function zonedInstant(date: string, minutes: number, timeZone: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, mo - 1, d, 0, minutes);
  const guess = wall - zoneOffsetMs(new Date(wall), timeZone);
  return new Date(wall - zoneOffsetMs(new Date(guess), timeZone));
}

export interface SlotWindow { dayOfWeek: number; startTime: string; endTime: string; slotMinutes: number; bufferMinutes: number }

/**
 * Every slot that starts on the given clinic date, from weekly windows written in the doctor's zone.
 * The doctor's day before or after can fall on that date, so all three are checked.
 */
export function slotsOnClinicDate(windows: readonly SlotWindow[], date: string, timeZone: string) {
  const from = clinicInstant(date, 0).getTime();
  const to = clinicInstant(date, 24 * 60).getTime();
  const slots: { startsAt: Date; durationMinutes: number; bufferMinutes: number }[] = [];
  for (const offset of [-1, 0, 1]) {
    const day = new Date(`${date}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + offset);
    const localDate = day.toISOString().slice(0, 10);
    for (const window of windows.filter((w) => w.dayOfWeek === day.getUTCDay())) {
      for (let m = hhmmToMinutes(window.startTime); m + window.slotMinutes <= hhmmToMinutes(window.endTime); m += window.slotMinutes) {
        const startsAt = zonedInstant(localDate, m, timeZone);
        if (startsAt.getTime() >= from && startsAt.getTime() < to) {
          slots.push({ startsAt, durationMinutes: window.slotMinutes, bufferMinutes: window.bufferMinutes });
        }
      }
    }
  }
  return slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
