import { describe, expect, it } from "vitest";
import { confidenceForDays, dailySeries, daysOfCover, detectDemandAnomalies, expiryRisks, forecastDemand, suggestReorder, zForServiceLevel } from "./forecast";

const now = new Date("2026-11-30T00:00:00Z");
const flat = (n: number, v: number) => new Array(n).fill(v);

describe("dailySeries", () => {
  it("zero-fills days and ignores events outside the window", () => {
    const from = new Date("2026-11-01T00:00:00Z"), to = new Date("2026-11-04T00:00:00Z");
    expect(dailySeries([{ at: new Date("2026-11-01T10:00:00Z"), units: 3 }, { at: new Date("2026-11-03T23:00:00Z"), units: 2 }, { at: new Date("2026-10-30T00:00:00Z"), units: 9 }, { at: new Date("2026-11-04T00:00:00Z"), units: 9 }], from, to)).toEqual([3, 0, 2]);
  });
});

describe("forecastDemand", () => {
  it("refuses to forecast from too little history and says so", () => {
    const f = forecastDemand(flat(5, 4), 14);
    expect(f.method).toBe("INSUFFICIENT_DATA"); expect(f.expectedUnits).toBe(0); expect(f.explanation).toContain("at least 14");
  });
  it("forecasts a steady series with a tight range and confidence by history length", () => {
    const f = forecastDemand(flat(60, 10), 7);
    expect(f.dailyMean).toBeCloseTo(10, 1); expect(f.expectedUnits).toBe(70); expect(f.lowUnits).toBe(70); expect(f.highUnits).toBe(70);
    expect(f.confidence).toBe("HIGH");
    expect([confidenceForDays(14), confidenceForDays(28), confidenceForDays(56)]).toEqual(["LOW", "MEDIUM", "HIGH"]);
  });
  it("widens the range for noisy demand", () => {
    const noisy = Array.from({ length: 60 }, (_, i) => (i % 2 ? 2 : 18));
    const f = forecastDemand(noisy, 7);
    expect(f.highUnits).toBeGreaterThan(f.expectedUnits); expect(f.lowUnits).toBeLessThan(f.expectedUnits);
  });
});

describe("suggestReorder", () => {
  it("computes the standard normal quantile", () => {
    expect(zForServiceLevel(0.95)).toBeCloseTo(1.645, 2); expect(zForServiceLevel(0.5)).toBeCloseTo(0, 5); expect(zForServiceLevel(0.99)).toBeCloseTo(2.326, 2);
  });
  const base = { leadTimeDays: 5, dailyMean: 10, dailyStd: 2, serviceLevel: 0.95, confidence: "HIGH" as const };
  it("recommends an order when position falls to the reorder point, within max stock, and explains the maths", () => {
    const r = suggestReorder({ ...base, onHand: 40, onOrder: 0, maxStock: 200 });
    expect(r.reorderPoint).toBe(58); expect(r.shouldReorder).toBe(true); expect(r.suggestedQuantity).toBe(88);
    expect(r.explanation).toContain("lead time");
    expect(suggestReorder({ ...base, onHand: 40, onOrder: 0, maxStock: 80 }).suggestedQuantity).toBe(40);
  });
  it("does not reorder when stock on hand plus on order covers demand", () => {
    expect(suggestReorder({ ...base, onHand: 30, onOrder: 60 }).shouldReorder).toBe(false);
    expect(suggestReorder({ ...base, onHand: 100, onOrder: 0 }).suggestedQuantity).toBe(0);
  });
  it("does not invent demand for an unused product", () => {
    expect(suggestReorder({ ...base, dailyMean: 0, dailyStd: 0, onHand: 0, onOrder: 0 }).shouldReorder).toBe(false);
  });
  it("computes days of cover", () => { expect(daysOfCover(50, 10)).toBe(5); expect(daysOfCover(50, 0)).toBeNull(); });
});

describe("expiryRisks", () => {
  const d = (n: number) => new Date(now.getTime() + n * 86_400_000);
  it("flags units that will not sell before expiry, FEFO-aware", () => {
    const r = expiryRisks([{ id: "a", quantity: 100, expiresAt: d(10) }, { id: "b", quantity: 50, expiresAt: d(20) }, { id: "c", quantity: 5, expiresAt: d(400) }], 5, now, 30);
    expect(r.find((x) => x.batchId === "a")).toMatchObject({ projectedUse: 50, unitsAtRisk: 50, daysToExpiry: 10 });
    expect(r.find((x) => x.batchId === "b")?.unitsAtRisk).toBe(50);
    expect(r.some((x) => x.batchId === "c")).toBe(false);
  });
  it("ignores expired and empty batches and flags everything when there is no demand", () => {
    expect(expiryRisks([{ id: "x", quantity: 5, expiresAt: d(-1) }, { id: "y", quantity: 0, expiresAt: d(5) }], 3, now, 30)).toEqual([]);
    expect(expiryRisks([{ id: "z", quantity: 8, expiresAt: d(5) }], 0, now, 30)[0].unitsAtRisk).toBe(8);
  });
});

describe("detectDemandAnomalies", () => {
  it("needs enough history and flags a recent spike or collapse", () => {
    expect(detectDemandAnomalies(flat(10, 5))).toEqual([]);
    const spike = [...Array.from({ length: 40 }, (_, i) => 10 + (i % 3)), 10, 11, 10, 60, 10, 11, 10];
    const a = detectDemandAnomalies(spike);
    expect(a).toHaveLength(1); expect(a[0]).toMatchObject({ direction: "SPIKE", value: 60 });
    const drop = [...Array.from({ length: 40 }, (_, i) => 20 + (i % 3)), 20, 21, 0, 0, 20, 21, 20];
    expect(detectDemandAnomalies(drop).every((x) => x.direction === "DROP")).toBe(true);
  });
  it("stays quiet for normal variation", () => {
    expect(detectDemandAnomalies([...Array.from({ length: 40 }, (_, i) => 10 + (i % 4)), 11, 12, 10, 13, 11, 10, 12])).toEqual([]);
  });
});
