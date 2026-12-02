import { describe, expect, it } from "vitest";
import { allocateFefo, dispenseFefo, movementProblems, signedDelta, type BatchLike } from "./ledger";

const now = new Date("2026-11-30");
const b = (id: string, quantity: number, days: number, over: Partial<BatchLike> = {}): BatchLike => ({ id, quantity, expiresAt: new Date(now.getTime() + days * 86_400_000), quarantined: false, recalled: false, ...over });

describe("allocateFefo", () => {
  it("takes the earliest expiry first and spans batches", () => {
    const r = allocateFefo([b("late", 10, 90), b("soon", 4, 10), b("mid", 5, 30)], 8, now);
    expect(r.allocations).toEqual([{ batchId: "soon", take: 4, balanceAfter: 0 }, { batchId: "mid", take: 4, balanceAfter: 1 }]);
    expect(r.shortfall).toBe(0);
  });
  it("never uses quarantined, recalled, expired or empty stock, and reports the shortfall", () => {
    const r = allocateFefo([b("q", 9, 10, { quarantined: true }), b("r", 9, 10, { recalled: true }), b("old", 9, -1), b("zero", 0, 10), b("ok", 3, 20)], 10, now);
    expect(r.allocations).toEqual([{ batchId: "ok", take: 3, balanceAfter: 0 }]);
    expect(r.shortfall).toBe(7);
  });
});

describe("movementProblems", () => {
  const base = { kind: "DISPENSE" as const, quantity: 5, balance: 10 };
  it("blocks overdraw and zero/negative quantities", () => {
    expect(movementProblems(base)).toEqual([]);
    expect(movementProblems({ ...base, quantity: 11 })).toEqual(["Only 10 unit(s) are on hand"]);
    expect(movementProblems({ ...base, quantity: 0 })[0]).toContain("positive");
    expect(movementProblems({ ...base, quantity: -2 })[0]).toContain("positive");
  });
  it("requires reasons, destinations and second approval where risk is higher", () => {
    expect(movementProblems({ kind: "WASTAGE", quantity: 1, balance: 5 })).toContain("A reason is required for this movement");
    expect(movementProblems({ kind: "TRANSFER_OUT", quantity: 1, balance: 5, sourceLocationId: "a", destLocationId: "a" })).toContain("Choose a different destination location");
    expect(movementProblems({ kind: "ADJUSTMENT", quantity: 60, balance: 100, reason: "count variance" })[0]).toContain("second approver");
    expect(movementProblems({ kind: "ADJUSTMENT", quantity: 60, balance: 100, reason: "count variance", approverId: "m" })).toEqual([]);
  });
  it("lets status-only movements carry a zero quantity but still need a destination for transfers", () => {
    expect(movementProblems({ kind: "QUARANTINE", quantity: 0, balance: 5, reason: "temperature excursion" })).toEqual([]);
    expect(movementProblems({ kind: "TRANSFER_OUT", quantity: 0, balance: 5, sourceLocationId: "a", destLocationId: "b" })).toEqual([]);
    expect(movementProblems({ kind: "TRANSFER_OUT", quantity: 0, balance: 5, sourceLocationId: "a" })).toContain("Choose a different destination location");
  });
  it("signs deltas by movement type", () => {
    expect(signedDelta("RECEIPT", 5)).toBe(5); expect(signedDelta("DISPENSE", 5)).toBe(-5); expect(signedDelta("WASTAGE", 2)).toBe(-2);
    expect(signedDelta("ADJUSTMENT", 3, true)).toBe(3); expect(signedDelta("ADJUSTMENT", 3, false)).toBe(-3); expect(signedDelta("QUARANTINE", 3)).toBe(0);
  });
});

describe("dispenseFefo", () => {
  /** In-memory tx: lets a concurrent writer win the first guarded decrement to prove the retry logic. */
  function fakeTx(initial: { id: string; quantity: number; days: number }[], stealFirst = false) {
    const rows = initial.map((r) => ({ id: r.id, quantity: r.quantity, expiresAt: new Date(now.getTime() + r.days * 86_400_000), quarantined: false, recalled: false, productId: null, locationId: null }));
    const ledger: { batchId: string; quantityDelta: number; balanceAfter: number }[] = [];
    let stolen = !stealFirst;
    return {
      rows, ledger,
      pharmacyStockBatch: {
        findMany: async () => rows.filter((r) => r.quantity > 0).sort((a, c) => a.expiresAt.getTime() - c.expiresAt.getTime()).map((r) => ({ ...r })),
        updateMany: async ({ where, data }: { where: { id: string; quantity: { gte: number } }; data: { quantity: { decrement: number } } }) => {
          const row = rows.find((r) => r.id === where.id)!;
          if (!stolen) { stolen = true; row.quantity -= 3; }
          if (row.quantity < where.quantity.gte) return { count: 0 };
          row.quantity -= data.quantity.decrement; return { count: 1 };
        },
      },
      inventoryTransaction: { create: async ({ data }: { data: { batchId: string; quantityDelta: number; balanceAfter: number } }) => { ledger.push(data); return data; } },
    };
  }
  it("dispenses FEFO and writes one ledger row per batch with the resulting balance", async () => {
    const tx = fakeTx([{ id: "a", quantity: 4, days: 10 }, { id: "b", quantity: 10, days: 60 }]);
    const r = await dispenseFefo(tx as never, { facilityId: "f", medicationName: "X", quantity: 6, actorId: "u", now });
    expect(r).toMatchObject({ covered: true, shortfall: 0, tracked: true });
    expect(tx.ledger.map((l) => [l.batchId, l.quantityDelta, l.balanceAfter])).toEqual([["a", -4, 0], ["b", -2, 8]]);
  });
  it("survives a concurrent dispense and never drives a batch negative", async () => {
    const tx = fakeTx([{ id: "a", quantity: 5, days: 10 }], true); // a competitor takes 3 first, leaving 2
    const r = await dispenseFefo(tx as never, { facilityId: "f", medicationName: "X", quantity: 5, actorId: "u", now });
    expect(tx.rows[0].quantity).toBeGreaterThanOrEqual(0);
    expect(r.covered).toBe(false);
    expect(r.shortfall).toBe(3);
    expect(tx.ledger.every((l) => l.balanceAfter >= 0)).toBe(true);
  });
  it("reports untracked medicines instead of pretending stock was reduced", async () => {
    const tx = fakeTx([]);
    expect(await dispenseFefo(tx as never, { facilityId: "f", medicationName: "none", quantity: 2, actorId: "u", now })).toMatchObject({ covered: false, tracked: false, shortfall: 2 });
  });
});
