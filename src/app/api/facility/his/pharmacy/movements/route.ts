import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { appendLedger, movementProblems, signedDelta } from "@/lib/pharmacy/ledger";

const MANUAL = ["WASTAGE", "ADJUSTMENT", "RETURN", "TRANSFER_OUT", "QUARANTINE", "RELEASE", "RECALL", "COUNT"] as const;
const schema = z.object({
  batchId: z.string().uuid(), kind: z.enum(MANUAL), quantity: z.number().int().min(0).max(1_000_000).default(0),
  reason: z.string().trim().max(300).optional(), destLocationId: z.string().uuid().nullish(),
  /** ADJUSTMENT only: true adds stock, false removes it. COUNT: `quantity` is the physically counted balance. */
  increase: z.boolean().default(false), approverId: z.string().uuid().nullish(),
});

// POST /api/facility/his/pharmacy/movements — record a non-dispense stock movement. Guarded, atomic, and always ledgered.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const body = await parseBody(req, schema);
  const batch = await prisma.pharmacyStockBatch.findFirst({ where: { id: body.batchId, facilityId: access.facility.id } });
  if (!batch) throw notFound("Stock batch not found");
  if (body.approverId) {
    if (body.approverId === user.id) throw badRequest("The approver must be a different person");
    if (!await prisma.facilityStaff.findFirst({ where: { userId: body.approverId, facilityId: access.facility.id, status: "ACTIVE", facilityRole: { in: ["OWNER", "FACILITY_MANAGER", "PHARMACIST", "DEPARTMENT_HEAD"] } }, select: { id: true } })) throw badRequest("Approver must be an active manager or pharmacist of this facility");
  }
  if (body.destLocationId && !await prisma.stockLocation.findFirst({ where: { id: body.destLocationId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("Destination location not found");
  const problems = movementProblems({ kind: body.kind, quantity: body.quantity, balance: batch.quantity, reason: body.reason, sourceLocationId: batch.locationId, destLocationId: body.destLocationId, approverId: body.approverId });
  if (problems.length) throw badRequest(problems.join("; "));

  const result = await prisma.$transaction(async (tx) => {
    let delta = 0; let data: Record<string, unknown> = {};
    if (body.kind === "COUNT") delta = body.quantity - batch.quantity;
    else delta = signedDelta(body.kind, body.quantity, body.increase); // transfers/quarantine/recall change status or location only (delta 0)
    if (body.kind === "TRANSFER_OUT") data = { locationId: body.destLocationId };
    if (body.kind === "QUARANTINE") data = { quarantined: true };
    if (body.kind === "RELEASE") data = { quarantined: false };
    if (body.kind === "RECALL") data = { recalled: true, quarantined: true };
    if (body.kind === "RELEASE" && batch.recalled) throw conflict("A recalled batch cannot be released");
    // Guarded write: the balance must still be what we validated against (no lost update, never negative).
    const guard = await tx.pharmacyStockBatch.updateMany({ where: { id: batch.id, quantity: batch.quantity }, data: { ...data, ...(delta ? { quantity: { increment: delta } } : {}) } });
    if (guard.count !== 1) throw conflict("Stock changed while you were working. Refresh and try again.");
    // A transfer moves the whole recorded batch to the destination (no quantity change); the ledger records the move.
    const ledgerKind = body.kind === "TRANSFER_OUT" ? "TRANSFER_OUT" : body.kind;
    const row = await appendLedger(tx, { facilityId: access.facility.id, batchId: batch.id, productId: batch.productId, kind: ledgerKind, quantityDelta: delta, balanceAfter: batch.quantity + delta, reason: body.reason ?? null, sourceLocationId: batch.locationId, destLocationId: body.destLocationId ?? null, exceptionApprovedById: body.approverId ?? null, actorId: user.id });
    return row;
  });
  await auditHis(access, "STOCK_MOVEMENT", "InventoryTransaction", result.id, req, { details: { kind: body.kind, delta: result.quantityDelta, batchId: batch.id } });
  return NextResponse.json({ transaction: result }, { status: 201 });
});

const listSchema = z.object({ batchId: z.string().uuid().optional(), productId: z.string().uuid().optional(), kind: z.enum(["RECEIPT", "DISPENSE", "TRANSFER_OUT", "TRANSFER_IN", "RETURN", "WASTAGE", "QUARANTINE", "RELEASE", "RECALL", "ADJUSTMENT", "COUNT"]).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) });

// GET — the stock ledger (newest first). Read-only: there is no edit or delete.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_FORMULARY", req, ["HOSPITAL", "PHARMACY"]);
  const q = parseQuery(req, listSchema);
  const rows = await prisma.inventoryTransaction.findMany({ where: { facilityId: access.facility.id, ...(q.batchId ? { batchId: q.batchId } : {}), ...(q.productId ? { productId: q.productId } : {}), ...(q.kind ? { kind: q.kind } : {}) }, orderBy: { createdAt: "desc" }, take: q.limit, include: { batch: { select: { medicationName: true, batchNumber: true } } } });
  return NextResponse.json({ transactions: rows });
});
