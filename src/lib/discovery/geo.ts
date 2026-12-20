/**
 * Geographic helpers for provider discovery.
 *
 * Distance is calculated on the server from stored provider coordinates. Patient
 * coordinates are used only for the current search and are never returned to
 * other users or written to a provider record.
 */

export const EARTH_RADIUS_KM = 6371;

export function isValidCoordinate(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    && latitude >= -90 && latitude <= 90
    && longitude >= -180 && longitude <= 180;
}

/** Great-circle distance in kilometres. */
export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A latitude/longitude box that fully contains a radius search. */
export function boundingBox(latitude: number, longitude: number, radiusKm: number) {
  const latDelta = radiusKm / 111.32;
  const cos = Math.cos((latitude * Math.PI) / 180);
  const lngDelta = Math.abs(cos) < 1e-6 ? 180 : radiusKm / (111.32 * cos);
  return {
    minLat: Math.max(-90, latitude - latDelta),
    maxLat: Math.min(90, latitude + latDelta),
    minLng: Math.max(-180, longitude - lngDelta),
    maxLng: Math.min(180, longitude + lngDelta),
  };
}

/** Human distance for provider cards; null when either point is unknown. */
export function formatDistance(km: number | null): string | null {
  if (km === null || !Number.isFinite(km) || km < 0) return null;
  if (km < 1) return "Less than 1 km away";
  if (km < 10) return `${km.toFixed(1)} km away`;
  return `${Math.round(km)} km away`;
}

/**
 * Parse a coordinate pair from query strings. Returns null unless both values
 * are present and valid, so a single stray value never widens a search silently.
 */
export function parseCoordinates(lat?: string | null, lng?: string | null): { latitude: number; longitude: number } | null {
  if (lat === undefined || lat === null || lng === undefined || lng === null) return null;
  if (lat.trim() === "" || lng.trim() === "") return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  return isValidCoordinate(latitude, longitude) ? { latitude, longitude } : null;
}

/** Allowed radius options, in kilometres. `null` means search anywhere. */
export const RADIUS_OPTIONS = [5, 10, 25, 50, 100] as const;

export function parseRadius(value?: string | null): number | null {
  if (!value || value === "any") return null;
  const parsed = Number(value);
  return (RADIUS_OPTIONS as readonly number[]).includes(parsed) ? parsed : null;
}

/**
 * Validate a latitude/longitude pair typed into a profile form. Both values are
 * optional, but a provider must supply both or neither so distance search never
 * runs on half a location.
 */
export function coordinatePairError(latitude: string, longitude: string): string | null {
  const lat = latitude.trim();
  const lng = longitude.trim();
  if (!lat && !lng) return null;
  if (!lat || !lng) return "Enter both latitude and longitude, or leave both blank.";
  const latitudeValue = Number(lat);
  const longitudeValue = Number(lng);
  if (!Number.isFinite(latitudeValue) || !Number.isFinite(longitudeValue)) return "Latitude and longitude must be numbers.";
  if (!isValidCoordinate(latitudeValue, longitudeValue)) {
    return "Latitude must be between -90 and 90, and longitude between -180 and 180.";
  }
  return null;
}

/** Convert a form value to the nullable number the API expects. */
export function toCoordinate(value: string): number | null {
  const trimmed = value.trim();
  return trimmed ? Number(trimmed) : null;
}
