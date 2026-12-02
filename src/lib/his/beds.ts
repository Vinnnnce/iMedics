/**
 * Bed state machine and placement validation.
 *
 * Pure functions, no I/O: the API routes call these inside their transactions so the rules live in one place
 * and are unit-tested. States: AVAILABLE, RESERVED, OCCUPIED, CLEANING, BLOCKED, MAINTENANCE, ISOLATION, OUT_OF_SERVICE.
 */
import { Prisma } from "@prisma/client";

export const BED_STATES = ["AVAILABLE", "RESERVED", "OCCUPIED", "CLEANING", "BLOCKED", "MAINTENANCE", "ISOLATION", "OUT_OF_SERVICE"] as const;
export type BedState = (typeof BED_STATES)[number];

export const BED_ACTIONS = [
  "RESERVE", "CANCEL_RESERVATION", "OCCUPY", "RELEASE", "MARK_CLEANED",
  "BLOCK", "BLOCK_MAINTENANCE", "BLOCK_ISOLATION", "OUT_OF_SERVICE", "UNBLOCK",
] as const;
export type BedAction = (typeof BED_ACTIONS)[number];

const BLOCKING: Partial<Record<BedAction, BedState>> = {
  BLOCK: "BLOCKED", BLOCK_MAINTENANCE: "MAINTENANCE", BLOCK_ISOLATION: "ISOLATION", OUT_OF_SERVICE: "OUT_OF_SERVICE",
};
export const BLOCK_STATES: readonly BedState[] = ["BLOCKED", "MAINTENANCE", "ISOLATION", "OUT_OF_SERVICE"];

/** Actions that must carry a human-readable reason. */
export const REASON_REQUIRED: readonly BedAction[] = ["BLOCK", "OUT_OF_SERVICE"];

export type Transition = { ok: true; to: BedState } | { ok: false; message: string };

/** The one place that says whether `action` is legal from `from`, and where it leads. */
export function nextBedState(from: BedState, action: BedAction): Transition {
  const blocking = BLOCKING[action];
  if (blocking) {
    if (from === "OCCUPIED") return { ok: false, message: "Bed is occupied" };
    return { ok: true, to: blocking };
  }
  switch (action) {
    case "RESERVE":
      return from === "AVAILABLE" ? { ok: true, to: "RESERVED" } : { ok: false, message: `Bed is ${from}, not AVAILABLE` };
    case "CANCEL_RESERVATION":
      return from === "RESERVED" ? { ok: true, to: "AVAILABLE" } : { ok: false, message: "Bed is not reserved" };
    case "OCCUPY":
      if (from === "OCCUPIED") return { ok: false, message: "Bed is already occupied" };
      return from === "AVAILABLE" || from === "RESERVED" ? { ok: true, to: "OCCUPIED" } : { ok: false, message: `Bed is ${from}` };
    case "RELEASE":
      return from === "OCCUPIED" ? { ok: true, to: "CLEANING" } : { ok: false, message: "Bed is not occupied" };
    case "MARK_CLEANED":
      return from === "CLEANING" ? { ok: true, to: "AVAILABLE" } : { ok: false, message: "Bed is not in CLEANING state" };
    case "UNBLOCK":
      return BLOCK_STATES.includes(from) ? { ok: true, to: "AVAILABLE" } : { ok: false, message: "Bed is not blocked" };
    default:
      return { ok: false, message: "Unknown bed action" };
  }
}

export interface PlacementPatient { gender?: string | null; ageYears?: number | null; needsIsolation?: boolean; requiredCapabilities?: readonly string[]; }
export interface PlacementWard { genderPolicy?: string | null; minAge?: number | null; maxAge?: number | null; status?: string | null; isolationCapable?: boolean | null; name?: string }
export interface PlacementBed { capabilities?: readonly string[] | null; accessible?: boolean | null; status?: string | null }

/**
 * Clinical-suitability checks before a placement. Returns every violation (empty = suitable) so the
 * caller can show them all and a clinician can decide whether to override with a documented reason.
 */
export function placementViolations(patient: PlacementPatient, ward: PlacementWard, bed: PlacementBed): string[] {
  const out: string[] = [];
  if (ward.status && ward.status !== "ACTIVE") out.push(`Ward is ${ward.status.toLowerCase()}`);
  const gender = patient.gender?.toUpperCase();
  if (ward.genderPolicy === "MALE" && gender && gender !== "MALE") out.push("Ward admits male patients only");
  if (ward.genderPolicy === "FEMALE" && gender && gender !== "FEMALE") out.push("Ward admits female patients only");
  if (ward.genderPolicy === "PEDIATRIC" && patient.ageYears != null && patient.ageYears >= 18) out.push("Ward admits paediatric patients only");
  if (patient.ageYears != null) {
    if (ward.minAge != null && patient.ageYears < ward.minAge) out.push(`Patient is younger than the ward minimum age (${ward.minAge})`);
    if (ward.maxAge != null && patient.ageYears > ward.maxAge) out.push(`Patient is older than the ward maximum age (${ward.maxAge})`);
  }
  if (patient.needsIsolation && !(ward.isolationCapable || ward.genderPolicy === "ISOLATION" || bed.status === "ISOLATION")) {
    out.push("Patient needs isolation precautions but this ward/bed is not isolation-capable");
  }
  const have = new Set((bed.capabilities ?? []).map((c) => c.toUpperCase()));
  for (const need of patient.requiredCapabilities ?? []) if (!have.has(need.toUpperCase())) out.push(`Bed lacks required capability: ${need}`);
  return out;
}

export function ageYears(dateOfBirth: Date, now: Date = new Date()): number {
  let years = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday = now.getUTCMonth() < dateOfBirth.getUTCMonth() || (now.getUTCMonth() === dateOfBirth.getUTCMonth() && now.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) years -= 1;
  return years;
}

/** True when a Prisma error is a unique-constraint race (another request took the bed or admission first). */
export function isBedRace(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export interface BedLike { status: string; wardId?: string }
export interface Occupancy { total: number; occupied: number; available: number; reserved: number; cleaning: number; blocked: number; occupancyRate: number | null }

/** Occupancy over bed states. Blocked beds (blocked/maintenance/isolation/out of service) leave the denominator-of-usable-beds. */
export function occupancy(beds: readonly BedLike[]): Occupancy {
  const count = (pred: (s: string) => boolean) => beds.filter((b) => pred(b.status)).length;
  const blocked = count((s) => (BLOCK_STATES as readonly string[]).includes(s));
  const occupied = count((s) => s === "OCCUPIED");
  const usable = beds.length - blocked;
  return {
    total: beds.length, occupied, available: count((s) => s === "AVAILABLE"), reserved: count((s) => s === "RESERVED"),
    cleaning: count((s) => s === "CLEANING"), blocked,
    occupancyRate: usable > 0 ? Math.round((occupied / usable) * 1000) / 10 : null,
  };
}

export interface StayLike { admittedAt: Date; endedAt: Date | null }
/** Mean length of stay in days over completed stays; null when there are none. */
export function averageLengthOfStayDays(stays: readonly StayLike[]): number | null {
  const done = stays.filter((s) => s.endedAt);
  if (!done.length) return null;
  const total = done.reduce((sum, s) => sum + (s.endedAt!.getTime() - s.admittedAt.getTime()), 0);
  return Math.round((total / done.length / 86_400_000) * 10) / 10;
}
