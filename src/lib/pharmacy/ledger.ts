/**
 * Perpetual stock ledger.
 *
 * Every stock change is one append-only InventoryTransaction carrying the movement, the resulting balance, who did it and why.
 * Corrections are new rows (the database rejects UPDATE/DELETE on the ledger). Quantity changes are atomic and guarded so two
 * concurrent dispenses can never drive a batch negative, and quarantined, recalled or expired stock is never dispensed.
 */
import type { Prisma } from "@prisma/client";

export const MOVEMENT_KINDS = ["RECEIPT", "DISPENSE", "TRANSFER_OUT", "TRANSFER_IN", "RETURN", "WASTAGE", "QUARANTINE", "RELEASE", "RECALL", "ADJUSTMENT", "COUNT"] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

export interface BatchLike { id: string; quantity: number; expiresAt: Date; quarantined: boolean; recalled: boolean; locationId?: string | null }
export interface Allocation { batchId: string; take: number; balanceAfter: number }

export const isDispensable = (b: BatchLike, now: Date) => b.quantity > 0 && !b.quarantined && !b.recalled && b.expiresAt > now;

/** First-expiry-first-out allocation over dispensable batches. Reports any shortfall instead of over-allocating. */
export function allocateFefo(batches: readonly BatchLike[], quantity: number, now: Date): { allocations: Allocation[]; shortfall: number } {
  const allocations: Allocation[] = [];
  let remaining = quantity;
  const eligible = batches.filter((b) => isDispensable(b, now)).sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime() || a.quantity - b.quantity);
  for (const b of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(b.quantity, remaining);
    allocations.push({ batchId: b.id, take, balanceAfter: b.quantity - take });
    remaining -= take;
  }
  return { allocations, shortfall: Math.max(0, remaining) };
}

/** Business rules for a manual movement, checked before any write. Returns the problems found (empty = allowed). */
/** Movements that change a batch's status or location, not its quantity. A transfer moves the whole recorded batch. */
export const STATUS_ONLY: readonly MovementKind[] = ["TRANSFER_OUT", "TRANSFER_IN", "QUARANTINE", "RELEASE", "RECALL", "COUNT"];

export function movementProblems(i: { kind: MovementKind; quantity: number; balance: number; reason?: string | null; sourceLocationId?: string | null; destLocationId?: string | null; approverId?: string | null; adjustmentApprovalThreshold?: number }): string[] {
  const out: string[] = [];
  if (!Number.isInteger(i.quantity) || i.quantity < 0 || (i.quantity === 0 && !STATUS_ONLY.includes(i.kind))) out.push("Quantity must be a positive whole number");
  const decreases = ["DISPENSE", "WASTAGE"].includes(i.kind);
  if (decreases && i.quantity > i.balance) out.push(`Only ${i.balance} unit(s) are on hand`);
  if (["WASTAGE", "ADJUSTMENT", "RECALL", "QUARANTINE", "COUNT"].includes(i.kind) && !(i.reason && i.reason.trim().length >= 3)) out.push("A reason is required for this movement");
  if (i.kind === "TRANSFER_OUT" && (!i.destLocationId || i.destLocationId === i.sourceLocationId)) out.push("Choose a different destination location");
  const threshold = i.adjustmentApprovalThreshold ?? 50;
  if (i.kind === "ADJUSTMENT" && Math.abs(i.quantity) >= threshold && !i.approverId) out.push(`Adjustments of ${threshold} units or more need a second approver`);
  return out;
}

/** Signed effect of a movement on the batch balance. COUNT sets the balance (delta computed by the caller). */
export function signedDelta(kind: MovementKind, quantity: number, adjustmentIncreases = false): number {
  switch (kind) {
    case "RECEIPT": case "TRANSFER_IN": case "RETURN": return quantity;
    case "DISPENSE": case "TRANSFER_OUT": case "WASTAGE": return -quantity;
    case "ADJUSTMENT": return adjustmentIncreases ? quantity : -quantity;
    default: return 0; // QUARANTINE/RELEASE/RECALL change status, not quantity; COUNT handled by caller
  }
}

type Tx = Prisma.TransactionClient;

/** Append one ledger row. `balanceAfter` must be the batch quantity AFTER the change. */
export function appendLedger(tx: Tx, row: { facilityId: string; batchId: string; productId?: string | null; kind: MovementKind; quantityDelta: number; balanceAfter: number; reason?: string | null; sourceLocationId?: string | null; destLocationId?: string | null; purchaseOrderId?: string | null; prescriptionId?: string | null; exceptionApprovedById?: string | null; actorId: string }) {
  return tx.inventoryTransaction.create({ data: { ...row, productId: row.productId ?? null, reason: row.reason ?? null, sourceLocationId: row.sourceLocationId ?? null, destLocationId: row.destLocationId ?? null, purchaseOrderId: row.purchaseOrderId ?? null, prescriptionId: row.prescriptionId ?? null, exceptionApprovedById: row.exceptionApprovedById ?? null } });
}

/**
 * Dispense by FEFO inside a transaction. Each decrement is a guarded updateMany (`quantity >= take`), so a concurrent dispense that
 * got there first makes this one re-read and continue with what is really left; stock never goes negative.
 */
export async function dispenseFefo(tx: Tx, i: { facilityId: string; medicationName: string; quantity: number; actorId: string; prescriptionId?: string | null; reason?: string; now?: Date }): Promise<{ covered: boolean; shortfall: number; tracked: boolean; allocations: Allocation[] }> {
  const now = i.now ?? new Date();
  let remaining = i.quantity;
  const done: Allocation[] = [];
  let tracked = false;
  for (let attempt = 0; attempt < 4 && remaining > 0; attempt++) {
    const batches = await tx.pharmacyStockBatch.findMany({ where: { facilityId: i.facilityId, medicationName: i.medicationName, quantity: { gt: 0 }, quarantined: false, recalled: false, expiresAt: { gt: now } }, orderBy: { expiresAt: "asc" } });
    if (batches.length) tracked = true;
    const { allocations } = allocateFefo(batches, remaining, now);
    if (!allocations.length) break;
    for (const a of allocations) {
      const batch = batches.find((b) => b.id === a.batchId)!;
      const res = await tx.pharmacyStockBatch.updateMany({ where: { id: a.batchId, quantity: { gte: a.take } }, data: { quantity: { decrement: a.take } } });
      if (res.count !== 1) continue; // lost a race: next pass re-reads the real balance
      await appendLedger(tx, { facilityId: i.facilityId, batchId: a.batchId, productId: batch.productId, kind: "DISPENSE", quantityDelta: -a.take, balanceAfter: a.balanceAfter, reason: i.reason ?? "Dispensed against prescription", prescriptionId: i.prescriptionId ?? null, sourceLocationId: batch.locationId, actorId: i.actorId });
      done.push(a);
      remaining -= a.take;
    }
  }
  return { covered: remaining <= 0, shortfall: Math.max(0, remaining), tracked, allocations: done };
}
