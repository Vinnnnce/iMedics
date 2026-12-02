import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { dailySeries, daysOfCover, detectDemandAnomalies, expiryRisks, forecastDemand, MODEL_VERSION, suggestReorder, MIN_HISTORY_DAYS } from "./forecast";

const DAY = 86_400_000;
export interface InsightSettings { enabled: boolean; serviceLevel: number; expiryWindowDays: number; anomalyZScore: number }
export const DEFAULT_SETTINGS: InsightSettings = { enabled: true, serviceLevel: 0.95, expiryWindowDays: 90, anomalyZScore: 3 };

export async function loadSettings(facilityId: string): Promise<InsightSettings> {
  const row = await prisma.inventoryAiSettings.findUnique({ where: { facilityId } });
  return row ? { enabled: row.enabled, serviceLevel: row.serviceLevel, expiryWindowDays: row.expiryWindowDays, anomalyZScore: row.anomalyZScore } : DEFAULT_SETTINGS;
}

/**
 * Analyse the facility's stock and propose actions. Everything created is a PROPOSED recommendation with its inputs, range and
 * model version; nothing is ordered, moved or changed. Only batches that are neither recalled nor quarantined count as stock.
 */
export async function runInventoryInsights(facilityId: string, settings: InsightSettings, now: Date = new Date()) {
  const from = new Date(now.getTime() - 90 * DAY);
  const [batches, dispenses, openItems, products] = await Promise.all([
    prisma.pharmacyStockBatch.findMany({ where: { facilityId }, select: { id: true, medicationName: true, quantity: true, expiresAt: true, quarantined: true, recalled: true, productId: true } }),
    prisma.inventoryTransaction.findMany({ where: { facilityId, kind: "DISPENSE", createdAt: { gte: from } }, select: { createdAt: true, quantityDelta: true, batch: { select: { medicationName: true } } } }),
    prisma.pharmacyPurchaseOrderItem.findMany({ where: { order: { facilityId, status: "SUBMITTED" } }, select: { medicationName: true, quantity: true, receivedQuantity: true } }),
    prisma.pharmacyProduct.findMany({ where: { facilityId, active: true }, select: { genericName: true, brandName: true, leadTimeDays: true, minStock: true, maxStock: true, safetyStock: true } }),
  ]);
  const productByName = new Map(products.map((p) => [(p.brandName ?? p.genericName).toLowerCase(), p]));
  const names = [...new Set(batches.map((b) => b.medicationName))];
  const proposals: { kind: string; subjectKey: string; summary: string; payload: Record<string, unknown> }[] = [];

  for (const name of names) {
    const own = batches.filter((b) => b.medicationName === name);
    const usable = own.filter((b) => !b.quarantined && !b.recalled && b.expiresAt > now);
    const onHand = usable.reduce((s, b) => s + b.quantity, 0);
    const onOrder = openItems.filter((i) => i.medicationName === name).reduce((s, i) => s + Math.max(0, i.quantity - i.receivedQuantity), 0);
    const series = dailySeries(dispenses.filter((d) => d.batch.medicationName === name).map((d) => ({ at: d.createdAt, units: -d.quantityDelta })), from, now);
    const forecast = forecastDemand(series, 14, from.getUTCDay());
    const product = productByName.get(name.toLowerCase());
    const inputs = { onHand, onOrder, historyDays: series.length, forecastModel: MODEL_VERSION };

    if (forecast.method !== "INSUFFICIENT_DATA") {
      const r = suggestReorder({ onHand, onOrder, leadTimeDays: product?.leadTimeDays ?? 7, dailyMean: forecast.dailyMean, dailyStd: forecast.dailyStd, serviceLevel: settings.serviceLevel, minStock: product?.minStock ?? null, maxStock: product?.maxStock ?? null, confidence: forecast.confidence });
      if (r.shouldReorder && r.suggestedQuantity > 0) proposals.push({ kind: "REORDER", subjectKey: name, summary: `Reorder ${r.suggestedQuantity} × ${name}`, payload: { ...inputs, suggestedQuantity: r.suggestedQuantity, reorderPoint: r.reorderPoint, forecast: { expectedUnits14d: forecast.expectedUnits, low: forecast.lowUnits, high: forecast.highUnits }, daysOfCover: daysOfCover(onHand, forecast.dailyMean), confidence: r.confidence, explanation: `${r.explanation} ${forecast.explanation}` } });
      const cover = daysOfCover(onHand, forecast.dailyMean);
      if (cover !== null && cover <= (product?.leadTimeDays ?? 7) && onOrder === 0) proposals.push({ kind: "STOCKOUT_RISK", subjectKey: name, summary: `${name}: about ${cover} day(s) of stock left`, payload: { ...inputs, daysOfCover: cover, dailyMean: Number(forecast.dailyMean.toFixed(2)), confidence: forecast.confidence, explanation: forecast.explanation } });
      for (const a of detectDemandAnomalies(series, settings.anomalyZScore)) proposals.push({ kind: "ANOMALY", subjectKey: `${name}#${a.index}`, summary: `${name}: unusual ${a.direction === "SPIKE" ? "high" : "low"} dispensing (${a.value} vs typical ${a.baseline})`, payload: { ...inputs, ...a, date: new Date(from.getTime() + a.index * DAY).toISOString().slice(0, 10), explanation: "Compared with the median and spread of earlier days (robust z-score). Review for stock-take error, outbreak, theft or data-entry mistakes.", confidence: forecast.confidence } });
    }
    const risks = expiryRisks(usable, forecast.method === "INSUFFICIENT_DATA" ? 0 : forecast.dailyMean, now, settings.expiryWindowDays);
    for (const r of risks) proposals.push({ kind: "EXPIRY_RISK", subjectKey: `${name}#${r.batchId}`, summary: `${name}: ${r.unitsAtRisk} unit(s) may expire in ${r.daysToExpiry} day(s)`, payload: { ...inputs, ...r, expiresAt: r.expiresAt.toISOString(), confidence: forecast.method === "INSUFFICIENT_DATA" ? "LOW" : forecast.confidence, explanation: forecast.method === "INSUFFICIENT_DATA" ? `Not enough dispensing history (need ${MIN_HISTORY_DAYS} days) to project use, so all remaining stock is flagged for review.` : `Projected use before expiry at ${forecast.dailyMean.toFixed(1)}/day, earliest-expiry first. Consider redistribution, return to supplier or a promotion.` } });
    for (const b of own.filter((b) => b.recalled && b.quantity > 0)) proposals.push({ kind: "RECALL_STOCK", subjectKey: `${name}#${b.id}`, summary: `${name}: ${b.quantity} unit(s) of a recalled batch are still on hand`, payload: { ...inputs, batchId: b.id, quantity: b.quantity, confidence: "HIGH", explanation: "Batch is marked recalled but still has stock. It is excluded from dispensing; arrange return or destruction." } });
  }

  // Idempotent: refresh an open proposal for the same subject instead of duplicating it.
  const open = await prisma.inventoryRecommendation.findMany({ where: { facilityId, status: "PROPOSED" }, select: { id: true, kind: true, subjectKey: true } });
  let created = 0, refreshed = 0;
  for (const p of proposals) {
    const existing = open.find((o) => o.kind === p.kind && o.subjectKey === p.subjectKey);
    const data = { summary: p.summary.slice(0, 400), payload: p.payload as Prisma.InputJsonValue, modelVersion: MODEL_VERSION };
    if (existing) { await prisma.inventoryRecommendation.update({ where: { id: existing.id }, data }); refreshed += 1; }
    else { await prisma.inventoryRecommendation.create({ data: { facilityId, kind: p.kind, subjectKey: p.subjectKey.slice(0, 200), ...data } }); created += 1; }
  }
  // Proposals that no longer apply are closed automatically so the queue reflects today's reality.
  const live = new Set(proposals.map((p) => `${p.kind}|${p.subjectKey}`));
  const stale = open.filter((o) => !live.has(`${o.kind}|${o.subjectKey}`)).map((o) => o.id);
  if (stale.length) await prisma.inventoryRecommendation.updateMany({ where: { id: { in: stale }, status: "PROPOSED" }, data: { status: "EXPIRED", decisionReason: "No longer applies after re-analysis" } });
  return { analysed: names.length, created, refreshed, closed: stale.length, modelVersion: MODEL_VERSION };
}
