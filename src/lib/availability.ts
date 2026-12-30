import { ApiError } from "./errors";

/**
 * Single source of truth for what is open. Telemedicine (patient and doctor) is
 * live; facility accounts reopen one at a time by flipping their entry here.
 */
export const ACCOUNT_AVAILABILITY = {
  patient: true,
  doctor: true,
  laboratory: false,
  diagnostic_centre: false,
  hospital: false,
  pharmacy: false,
} as const;

export type AccountTypeKey = keyof typeof ACCOUNT_AVAILABILITY;
export type OpenAccountType = {
  [K in AccountTypeKey]: (typeof ACCOUNT_AVAILABILITY)[K] extends true ? K : never;
}[AccountTypeKey];

export const OPEN_ACCOUNT_TYPES = (Object.keys(ACCOUNT_AVAILABILITY) as AccountTypeKey[]).filter(
  (key): key is OpenAccountType => ACCOUNT_AVAILABILITY[key],
);

export function isOpenAccountType(value: unknown): value is OpenAccountType {
  return (OPEN_ACCOUNT_TYPES as readonly unknown[]).includes(value);
}

/**
 * Facility-dependent features: public directories, facility ordering, pharmacy
 * fulfilment and facility bookings. Off unless explicitly enabled. Existing
 * records stay readable either way.
 */
export function facilityServicesEnabled(): boolean {
  // Literal property access so Next.js can inline it into client bundles.
  return process.env.NEXT_PUBLIC_FEATURE_FACILITY_SERVICES === "true";
}

export function assertFacilityServicesEnabled(): void {
  if (!facilityServicesEnabled()) throw new ApiError(403, "Facility services are coming soon");
}
