/**
 * Explainable inventory analytics. Plain statistics, no black box: every output carries the numbers it used, an uncertainty
 * range and a confidence label based on how much history exists. Nothing here acts: results become PROPOSED recommendations
 * that a pharmacist approves, rejects or overrides, and are never used for clinical decisions.
 */
export const MODEL_VERSION = "inv-stats-1.0";
const DAY = 86_400_000;

export type Confidence = "LOW" | "MEDIUM" | "HIGH";
export const confidenceForDays = (days: number): Confidence => (days >= 56 ? "HIGH" : days >= 28 ? "MEDIUM" : "LOW");
/** Below this many days of history no forecast is attempted. */
export const MIN_HISTORY_DAYS = 14;

/** Zero-filled units dispensed per UTC day over [from, to). */
export function dailySeries(events: readonly { at: Date; units: number }[], from: Date, to: Date): number[] {
  const days = Math.max(0, Math.round((to.getTime() - from.getTime()) / DAY));
  const out = new Array<number>(days).fill(0);
  for (const e of events) {
    const i = Math.floor((e.at.getTime() - from.getTime()) / DAY);
    if (i >= 0 && i < days) out[i] += Math.max(0, e.units);
  }
  return out;
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const std = (xs: readonly number[]) => { if (xs.length < 2) return 0; const m = mean(xs); return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)); };
const median = (xs: readonly number[]) => { const s = [...xs].sort((a, b) => a - b); const h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : 0; };

export interface DemandForecast {
  method: "EWMA_WEEKDAY" | "INSUFFICIENT_DATA";
  historyDays: number; confidence: Confidence;
  dailyMean: number; dailyStd: number;
  horizonDays: number; expectedUnits: number; lowUnits: number; highUnits: number;
  explanation: string;
}

/**
 * Daily demand = exponentially weighted mean (α=0.3) blended 50/50 with the same-weekday average when there are ≥4 weeks.
 * The 80% interval uses the residual standard deviation, scaled by √horizon for the total.
 */
export function forecastDemand(series: readonly number[], horizonDays: number, startWeekday = 0): DemandForecast {
  const n = series.length;
  if (n < MIN_HISTORY_DAYS) {
    return { method: "INSUFFICIENT_DATA", historyDays: n, confidence: "LOW", dailyMean: 0, dailyStd: 0, horizonDays, expectedUnits: 0, lowUnits: 0, highUnits: 0, explanation: `Only ${n} day(s) of dispensing history; at least ${MIN_HISTORY_DAYS} are needed before forecasting.` };
  }
  let ewma = series[0];
  for (let i = 1; i < n; i++) ewma = 0.3 * series[i] + 0.7 * ewma;
  const byWeekday = Array.from({ length: 7 }, () => [] as number[]);
  series.forEach((v, i) => byWeekday[(startWeekday + i) % 7].push(v));
  const seasonal = n >= 28;
  const perDay: number[] = [];
  for (let d = 0; d < horizonDays; d++) {
    const w = byWeekday[(startWeekday + n + d) % 7];
    perDay.push(seasonal && w.length ? 0.5 * ewma + 0.5 * mean(w) : ewma);
  }
  const residuals = series.map((v, i) => v - (seasonal ? 0.5 * ewma + 0.5 * mean(byWeekday[(startWeekday + i) % 7]) : ewma));
  const sigma = std(residuals);
  const expected = perDay.reduce((a, b) => a + b, 0);
  const spread = 1.2816 * sigma * Math.sqrt(horizonDays); // 80% two-sided
  return {
    method: "EWMA_WEEKDAY", historyDays: n, confidence: confidenceForDays(n), dailyMean: mean(perDay), dailyStd: sigma, horizonDays,
    expectedUnits: Math.round(expected), lowUnits: Math.max(0, Math.round(expected - spread)), highUnits: Math.round(expected + spread),
    explanation: `${n} days of history; EWMA(α=0.3)${seasonal ? " blended with same-weekday average" : ""}; 80% range from residual σ=${sigma.toFixed(2)}.`,
  };
}

/** Inverse standard normal (Acklam), for service-level → z. */
export function zForServiceLevel(p: number): number {
  const q = Math.min(0.9999, Math.max(0.5, p));
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (q > 0.97575) { const r = Math.sqrt(-2 * Math.log(1 - q)); return -((((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1)); }
  const r = (q - 0.5) ** 2; const t = q - 0.5;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * t / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export interface ReorderInput { onHand: number; onOrder: number; leadTimeDays: number; dailyMean: number; dailyStd: number; serviceLevel: number; reviewDays?: number; minStock?: number | null; maxStock?: number | null; confidence: Confidence }
export interface ReorderSuggestion { reorderPoint: number; position: number; shouldReorder: boolean; suggestedQuantity: number; explanation: string; confidence: Confidence }

/** (s, S) policy: reorder point = demand over lead time + z·σ·√lead time; order up to that plus one review period. Capped by max stock. */
export function suggestReorder(i: ReorderInput): ReorderSuggestion {
  const z = zForServiceLevel(i.serviceLevel);
  const lt = Math.max(1, i.leadTimeDays);
  const safety = z * i.dailyStd * Math.sqrt(lt);
  const reorderPoint = Math.max(i.minStock ?? 0, Math.ceil(i.dailyMean * lt + safety));
  const position = i.onHand + i.onOrder;
  const shouldReorder = position <= reorderPoint && (i.dailyMean > 0 || (i.minStock ?? 0) > position);
  let target = Math.ceil(reorderPoint + i.dailyMean * (i.reviewDays ?? 7));
  if (i.maxStock != null) target = Math.min(target, i.maxStock);
  const suggestedQuantity = shouldReorder ? Math.max(0, target - position) : 0;
  return {
    reorderPoint, position, shouldReorder, suggestedQuantity, confidence: i.confidence,
    explanation: `Position ${position} (on hand ${i.onHand} + on order ${i.onOrder}) vs reorder point ${reorderPoint} = ${i.dailyMean.toFixed(1)}/day × ${lt}d lead time + safety ${Math.ceil(safety)} (service level ${(i.serviceLevel * 100).toFixed(0)}%, z=${z.toFixed(2)}).`,
  };
}

export interface ExpiryRisk { batchId: string; quantity: number; expiresAt: Date; daysToExpiry: number; projectedUse: number; unitsAtRisk: number }
/** FEFO consumption projected at the forecast daily mean: units a batch is unlikely to sell before it expires. */
export function expiryRisks(batches: readonly { id: string; quantity: number; expiresAt: Date }[], dailyMean: number, now: Date, windowDays: number): ExpiryRisk[] {
  const live = batches.filter((b) => b.quantity > 0 && b.expiresAt > now).sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
  const out: ExpiryRisk[] = [];
  let ahead = 0;
  for (const b of live) {
    const daysToExpiry = Math.floor((b.expiresAt.getTime() - now.getTime()) / DAY);
    const usable = Math.max(0, dailyMean * daysToExpiry - ahead);
    const projectedUse = Math.min(b.quantity, Math.round(usable));
    const unitsAtRisk = b.quantity - projectedUse;
    if (daysToExpiry <= windowDays && unitsAtRisk > 0) out.push({ batchId: b.id, quantity: b.quantity, expiresAt: b.expiresAt, daysToExpiry, projectedUse, unitsAtRisk });
    ahead += b.quantity;
  }
  return out;
}

export interface Anomaly { index: number; value: number; baseline: number; score: number; direction: "SPIKE" | "DROP" }
/** Robust (median/MAD) outlier check on the most recent `recent` days against the earlier history. Needs ≥ MIN_HISTORY_DAYS. */
export function detectDemandAnomalies(series: readonly number[], zThreshold = 3, recent = 7): Anomaly[] {
  if (series.length < MIN_HISTORY_DAYS + recent) return [];
  const base = series.slice(0, series.length - recent);
  const med = median(base);
  const mad = median(base.map((v) => Math.abs(v - med))) * 1.4826 || std(base) || 1;
  const out: Anomaly[] = [];
  for (let i = series.length - recent; i < series.length; i++) {
    const score = (series[i] - med) / mad;
    if (Math.abs(score) >= zThreshold && (series[i] > med * 1.5 || series[i] < med * 0.5)) out.push({ index: i, value: series[i], baseline: med, score: Math.round(score * 10) / 10, direction: score > 0 ? "SPIKE" : "DROP" });
  }
  return out;
}

/** Days of stock left at the forecast rate; null when demand is zero/unknown. */
export const daysOfCover = (onHand: number, dailyMean: number): number | null => (dailyMean > 0 ? Math.floor(onHand / dailyMean) : null);
