import { describe, expect, it } from "vitest";
import { boundingBox, coordinatePairError, formatDistance, haversineKm, isValidCoordinate, parseCoordinates, parseRadius, toCoordinate } from "./geo";

describe("discovery geography", () => {
  it("validates real coordinates", () => {
    expect(isValidCoordinate(6.5244, 3.3792)).toBe(true);
    expect(isValidCoordinate(91, 0)).toBe(false);
    expect(isValidCoordinate(0, 181)).toBe(false);
  });
  it("measures distance between Lagos and Abuja", () => {
    const km = haversineKm(6.5244, 3.3792, 9.0765, 7.3986);
    expect(km).toBeGreaterThan(500);
    expect(km).toBeLessThan(600);
  });
  it("formats short distances in metres", () => {
    expect(formatDistance(0.4)).toBe("Less than 1 km away");
    expect(formatDistance(12.34)).toBe("12 km away");
    expect(formatDistance(null)).toBeNull();
  });
  it("builds a bounding box around a point", () => {
    const box = boundingBox(0, 0, 10);
    expect(box.minLat).toBeLessThan(0);
    expect(box.maxLat).toBeGreaterThan(0);
  });
  it("accepts an empty or complete coordinate pair", () => {
    expect(coordinatePairError("", "")).toBeNull();
    expect(coordinatePairError("6.5244", "3.3792")).toBeNull();
    expect(toCoordinate("6.5244")).toBe(6.5244);
    expect(toCoordinate(" ")).toBeNull();
  });
  it("rejects half a pair, non-numbers and out-of-range values", () => {
    expect(coordinatePairError("6.5", "")).toContain("both");
    expect(coordinatePairError("north", "3.4")).toContain("numbers");
    expect(coordinatePairError("91", "3.4")).toContain("between -90 and 90");
    expect(coordinatePairError("6.5", "181")).toContain("between -90 and 90");
  });
  it("parses optional radius and coordinates", () => {
    expect(parseRadius(undefined)).toBeNull();
    expect(parseRadius("25")).toBe(25);
    expect(parseRadius("7")).toBeNull();
    expect(parseCoordinates("6.5", "3.4")).toEqual({ latitude: 6.5, longitude: 3.4 });
    expect(parseCoordinates("nope", "3.4")).toBeNull();
  });
});
