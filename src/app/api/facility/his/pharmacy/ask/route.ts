import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { parseInventoryQuestion, SUPPORTED_QUESTIONS } from "@/lib/pharmacy/query";

const schema = z.object({ question: z.string().trim().min(3).max(300) });
const DAY = 86_400_000;

// POST /api/facility/his/pharmacy/ask — natural-language questions answered from a fixed set of facility-scoped queries.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const { question } = await parseBody(req, schema);
  const intent = parseInventoryQuestion(question);
  const facilityId = access.facility.id;
  const now = new Date();
  const usable = { facilityId, quantity: { gt: 0 }, quarantined: false, recalled: false } as const;

  switch (intent.type) {
    case "LOW_STOCK": {
      const batches = await prisma.pharmacyStockBatch.findMany({ where: { ...usable, expiresAt: { gt: now } }, select: { medicationName: true, quantity: true } });
      const totals = new Map<string, number>(); for (const b of batches) totals.set(b.medicationName, (totals.get(b.medicationName) ?? 0) + b.quantity);
      const products = await prisma.pharmacyProduct.findMany({ where: { facilityId, active: true }, select: { genericName: true, brandName: true, reorderPoint: true, minStock: true } });
      const threshold = new Map(products.map((p) => [(p.brandName ?? p.genericName).toLowerCase(), p.reorderPoint ?? p.minStock]));
      const rows = [...totals].map(([name, qty]) => ({ name, quantity: qty, threshold: threshold.get(name.toLowerCase()) ?? null })).filter((r) => r.threshold != null && r.quantity <= r.threshold!).sort((a, b) => a.quantity - b.quantity);
      return NextResponse.json({ intent, answer: rows.length ? `${rows.length} medicine(s) are at or below their configured reorder level.` : "No medicine is at or below a configured reorder level. (Only products with a reorder point or minimum stock are checked.)", rows });
    }
    case "EXPIRING": {
      const rows = await prisma.pharmacyStockBatch.findMany({ where: { ...usable, expiresAt: { gt: now, lte: new Date(now.getTime() + intent.days * DAY) } }, orderBy: { expiresAt: "asc" }, take: 100, select: { medicationName: true, batchNumber: true, quantity: true, expiresAt: true } });
      return NextResponse.json({ intent, answer: `${rows.length} batch(es) expire within ${intent.days} day(s).`, rows });
    }
    case "EXPIRED": {
      const rows = await prisma.pharmacyStockBatch.findMany({ where: { facilityId, quantity: { gt: 0 }, expiresAt: { lte: now } }, orderBy: { expiresAt: "desc" }, take: 100, select: { medicationName: true, batchNumber: true, quantity: true, expiresAt: true } });
      return NextResponse.json({ intent, answer: `${rows.length} expired batch(es) still show stock. They are excluded from dispensing; record wastage to clear them.`, rows });
    }
    case "STOCK_OF": {
      const rows = await prisma.pharmacyStockBatch.findMany({ where: { facilityId, medicationName: { contains: intent.name, mode: "insensitive" }, quantity: { gt: 0 } }, orderBy: { expiresAt: "asc" }, take: 100, select: { medicationName: true, batchNumber: true, quantity: true, expiresAt: true, quarantined: true, recalled: true } });
      const dispensable = rows.filter((r) => !r.quarantined && !r.recalled && r.expiresAt > now).reduce((s, r) => s + r.quantity, 0);
      return NextResponse.json({ intent, answer: rows.length ? `${dispensable} unit(s) are available to dispense across ${rows.length} batch(es) matching “${intent.name}”.` : `No stock found matching “${intent.name}”.`, rows });
    }
    case "TOP_DISPENSED": {
      const tx = await prisma.inventoryTransaction.findMany({ where: { facilityId, kind: "DISPENSE", createdAt: { gte: new Date(now.getTime() - intent.days * DAY) } }, select: { quantityDelta: true, batch: { select: { medicationName: true } } } });
      const totals = new Map<string, number>(); for (const t of tx) totals.set(t.batch.medicationName, (totals.get(t.batch.medicationName) ?? 0) - t.quantityDelta);
      const rows = [...totals].map(([name, units]) => ({ name, units })).sort((a, b) => b.units - a.units).slice(0, 10);
      return NextResponse.json({ intent, answer: rows.length ? `Top dispensed medicines in the last ${intent.days} day(s).` : "No dispensing is recorded in the stock ledger for that period.", rows });
    }
    case "STOCKOUT_RISK": {
      const rows = await prisma.inventoryRecommendation.findMany({ where: { facilityId, kind: "STOCKOUT_RISK", status: "PROPOSED" }, orderBy: { createdAt: "desc" }, take: 50, select: { summary: true, payload: true } });
      return NextResponse.json({ intent, answer: rows.length ? `${rows.length} medicine(s) are projected to run out before a reorder could arrive.` : "No stock-out risks are open. Run an analysis if it has not been run recently.", rows });
    }
    case "VALUE": {
      const rows = await prisma.pharmacyStockBatch.findMany({ where: { facilityId, quantity: { gt: 0 }, expiresAt: { gt: now } }, select: { quantity: true, unitCost: true } });
      const priced = rows.filter((r) => r.unitCost); const value = priced.reduce((s, r) => s + r.quantity * r.unitCost!.toNumber(), 0);
      return NextResponse.json({ intent, answer: `Stock value ${value.toFixed(2)} across ${priced.length} priced batch(es)${rows.length > priced.length ? `; ${rows.length - priced.length} batch(es) have no unit cost and are not counted` : ""}.`, rows: [] });
    }
    default:
      return NextResponse.json({ intent, answer: "I can answer a fixed set of inventory questions. I do not guess.", supported: SUPPORTED_QUESTIONS, rows: [] });
  }
});
