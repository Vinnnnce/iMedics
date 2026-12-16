import { Prisma, type InvoicePaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, conflict, notFound } from "@/lib/errors";
import { formatNumber, nextSequence } from "@/lib/his/numbering";
import { fromMinor, toMinor, type Minor } from "./money";
import {
  BillingRuleError, assertCanIssue, assertCanPay, assertCanRefund, assertCanVoid, invoiceTotals, lineTotal,
  netPaid, refundableOnPayment, settledStatus, type LineInput, type Settlement,
} from "./invoice";

/**
 * Persistence for the billing domain. Every function:
 *  - is scoped to one facility (an invoice of another facility is simply "not found"),
 *  - runs in one transaction that row-locks the invoice, so two cashiers cannot over-collect,
 *  - writes an append-only ledger entry for each money event, and
 *  - leaves permission checks and HTTP audit to the route.
 */

const VALIDATION = new Set(["LINE_DESCRIPTION", "LINE_QUANTITY", "LINE_PRICE", "LINE_DISCOUNT", "NO_LINES", "PAYMENT_AMOUNT", "REFUND_AMOUNT"]);

/** Translate a pure-rule failure into a safe API error: 400 for bad input, 409 for a conflicting invoice state. */
export async function billingGuard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof BillingRuleError) throw new ApiError(VALIDATION.has(error.code) ? 400 : 409, error.message, error.code);
    throw error;
  }
}

const settlementOf = (inv: { total: Prisma.Decimal; amountPaid: Prisma.Decimal; amountRefunded: Prisma.Decimal }): Settlement => ({
  total: toMinor(inv.total), paid: toMinor(inv.amountPaid), refunded: toMinor(inv.amountRefunded),
});

async function lockInvoice(tx: Prisma.TransactionClient, facilityId: string, invoiceId: string) {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM facility_invoices WHERE id = ${invoiceId}::uuid AND facility_id = ${facilityId}::uuid FOR UPDATE`;
  if (locked.length === 0) throw notFound("Invoice not found");
  return tx.facility_invoices.findUniqueOrThrow({ where: { id: invoiceId } });
}

function ledger(
  tx: Prisma.TransactionClient,
  data: { facilityId: string; invoiceId: string; entryType: "INVOICE_ISSUED" | "PAYMENT_RECEIVED" | "REFUND_ISSUED" | "INVOICE_VOIDED";
    amount: Minor; cashEffect: Minor; actorId: string; referenceType?: string; referenceId?: string },
) {
  return tx.facility_ledger_entries.create({
    data: { ...data, amount: fromMinor(data.amount), cashEffect: fromMinor(data.cashEffect) },
    select: { id: true },
  });
}

export interface NewInvoice {
  patientId: string;
  encounterId?: string | null;
  currency?: string;
  dueAt?: Date | null;
  lines: (LineInput & { sourceType?: string | null; sourceId?: string | null })[];
}

export function createDraftInvoice(facilityId: string, actorId: string, input: NewInvoice) {
  return billingGuard(async () => {
    const totals = invoiceTotals(input.lines);
    return prisma.$transaction(async (tx) => {
      if (input.encounterId) {
        const encounter = await tx.encounter.findFirst({ where: { id: input.encounterId, facilityId, patientId: input.patientId }, select: { id: true } });
        if (!encounter) throw notFound("Encounter not found for this patient");
      }
      const id = crypto.randomUUID();
      return tx.facility_invoices.create({
        data: {
          id, facilityId, patientId: input.patientId, encounterId: input.encounterId ?? null,
          invoiceNumber: `DRAFT-${id.slice(0, 8).toUpperCase()}`, status: "DRAFT", currency: input.currency ?? "NGN",
          subtotal: fromMinor(totals.subtotal), discountTotal: fromMinor(totals.discountTotal), total: fromMinor(totals.total),
          dueAt: input.dueAt ?? null, createdById: actorId,
          lines: {
            create: input.lines.map((l, i) => ({
              facilityId, sortOrder: i, description: l.description.trim(), quantity: l.quantity,
              unitPrice: fromMinor(l.unitPrice), discount: fromMinor(l.discount ?? 0), lineTotal: fromMinor(lineTotal(l)),
              sourceType: l.sourceType ?? null, sourceId: l.sourceId ?? null,
            })),
          },
        },
        include: { lines: { orderBy: { sortOrder: "asc" } } },
      });
    });
  });
}

/** Freezes the lines, allocates the invoice number, and records the receivable. */
export function issueInvoice(facilityId: string, actorId: string, invoiceId: string) {
  return billingGuard(() => prisma.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, facilityId, invoiceId);
    assertCanIssue(inv.status);
    const lines = await tx.facility_invoicesLine.findMany({ where: { invoiceId }, orderBy: { sortOrder: "asc" } });
    // Totals are recomputed from the lines at the moment of issue: lines are the source of truth.
    const totals = invoiceTotals(lines.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: toMinor(l.unitPrice), discount: toMinor(l.discount) })));
    const year = new Date().getUTCFullYear();
    const number = formatNumber("INV", year, await nextSequence(tx, facilityId, "INVOICE", year));
    const issued = await tx.facility_invoices.update({
      where: { id: invoiceId },
      data: {
        status: "ISSUED", invoiceNumber: number, issuedAt: new Date(), issuedById: actorId,
        subtotal: fromMinor(totals.subtotal), discountTotal: fromMinor(totals.discountTotal), total: fromMinor(totals.total),
      },
    });
    await ledger(tx, { facilityId, invoiceId, entryType: "INVOICE_ISSUED", amount: totals.total, cashEffect: 0, actorId });
    return issued;
  }));
}

export interface NewPayment {
  invoiceId: string;
  amount: Minor;
  method: InvoicePaymentMethod;
  reference?: string | null;
  idempotencyKey?: string | null;
}

export function recordPayment(facilityId: string, actorId: string, input: NewPayment) {
  return billingGuard(() => prisma.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, facilityId, input.invoiceId);

    // Replays of the same request return the original receipt instead of collecting twice.
    if (input.idempotencyKey) {
      const existing = await tx.facility_invoicesPayment.findUnique({
        where: { facilityId_idempotencyKey: { facilityId, idempotencyKey: input.idempotencyKey } },
      });
      if (existing) {
        if (existing.invoiceId !== input.invoiceId || toMinor(existing.amount) !== input.amount) {
          throw conflict("This idempotency key was already used for a different payment");
        }
        return { payment: existing, invoice: inv, replayed: true as const };
      }
    }

    const settlement = settlementOf(inv);
    assertCanPay(inv.status, settlement, input.amount);
    const year = new Date().getUTCFullYear();
    const receiptNumber = formatNumber("RCT", year, await nextSequence(tx, facilityId, "RECEIPT", year));
    const payment = await tx.facility_invoicesPayment.create({
      data: {
        invoiceId: input.invoiceId, facilityId, amount: fromMinor(input.amount), method: input.method,
        reference: input.reference ?? null, receiptNumber, idempotencyKey: input.idempotencyKey ?? null, receivedById: actorId,
      },
    });
    const next = { ...settlement, paid: settlement.paid + input.amount };
    const invoice = await tx.facility_invoices.update({
      where: { id: input.invoiceId },
      data: { amountPaid: fromMinor(next.paid), status: settledStatus(next) },
    });
    await ledger(tx, { facilityId, invoiceId: input.invoiceId, entryType: "PAYMENT_RECEIVED", amount: input.amount, cashEffect: input.amount, actorId, referenceType: "PAYMENT", referenceId: payment.id });
    return { payment, invoice, replayed: false as const };
  }));
}

export interface NewRefund {
  invoiceId: string;
  paymentId: string;
  amount: Minor;
  reason: string;
  idempotencyKey?: string | null;
}

export function refundPayment(facilityId: string, actorId: string, input: NewRefund) {
  return billingGuard(() => prisma.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, facilityId, input.invoiceId);

    if (input.idempotencyKey) {
      const existing = await tx.facility_invoicesRefund.findUnique({
        where: { facilityId_idempotencyKey: { facilityId, idempotencyKey: input.idempotencyKey } },
      });
      if (existing) {
        if (existing.paymentId !== input.paymentId || toMinor(existing.amount) !== input.amount) {
          throw conflict("This idempotency key was already used for a different refund");
        }
        return { refund: existing, invoice: inv, replayed: true as const };
      }
    }

    const payment = await tx.facility_invoicesPayment.findFirst({ where: { id: input.paymentId, invoiceId: input.invoiceId, facilityId } });
    if (!payment) throw notFound("Payment not found on this invoice");
    const already = await tx.facility_invoicesRefund.aggregate({ where: { paymentId: payment.id }, _sum: { amount: true } });
    const refundable = refundableOnPayment(toMinor(payment.amount), toMinor(already._sum.amount ?? 0));
    if (input.amount > refundable) throw new BillingRuleError("Refund exceeds what this payment still allows", "OVER_REFUND");

    const settlement = settlementOf(inv);
    assertCanRefund(inv.status, settlement, input.amount);
    const refund = await tx.facility_invoicesRefund.create({
      data: {
        invoiceId: input.invoiceId, paymentId: payment.id, facilityId, amount: fromMinor(input.amount),
        reason: input.reason, idempotencyKey: input.idempotencyKey ?? null, approvedById: actorId,
      },
    });
    const next = { ...settlement, refunded: settlement.refunded + input.amount };
    const invoice = await tx.facility_invoices.update({
      where: { id: input.invoiceId },
      data: { amountRefunded: fromMinor(next.refunded), status: settledStatus(next) },
    });
    await ledger(tx, { facilityId, invoiceId: input.invoiceId, entryType: "REFUND_ISSUED", amount: input.amount, cashEffect: -input.amount, actorId, referenceType: "REFUND", referenceId: refund.id });
    return { refund, invoice, replayed: false as const };
  }));
}

export function voidInvoice(facilityId: string, actorId: string, invoiceId: string, reason: string) {
  return billingGuard(() => prisma.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, facilityId, invoiceId);
    const settlement = settlementOf(inv);
    assertCanVoid(inv.status, settlement);
    const wasIssued = inv.status !== "DRAFT";
    const voided = await tx.facility_invoices.update({
      where: { id: invoiceId },
      data: { status: "VOID", voidedAt: new Date(), voidedById: actorId, voidReason: reason },
    });
    if (wasIssued) await ledger(tx, { facilityId, invoiceId, entryType: "INVOICE_VOIDED", amount: settlement.total, cashEffect: 0, actorId });
    return voided;
  }));
}

/**
 * Recomputes an invoice's money from its source records (payments, refunds, ledger) and reports whether
 * the stored figures agree. Blueprint Phase 5 exit gate: "reports reconcile to source events".
 */
export async function reconcileInvoice(facilityId: string, invoiceId: string) {
  const inv = await prisma.facility_invoices.findFirst({ where: { id: invoiceId, facilityId } });
  if (!inv) throw notFound("Invoice not found");
  const [payments, refunds, ledgerSum] = await Promise.all([
    prisma.facility_invoicesPayment.aggregate({ where: { invoiceId }, _sum: { amount: true } }),
    prisma.facility_invoicesRefund.aggregate({ where: { invoiceId }, _sum: { amount: true } }),
    prisma.facilityLedgerEntry.aggregate({ where: { invoiceId }, _sum: { cashEffect: true } }),
  ]);
  const paid = toMinor(payments._sum.amount ?? 0);
  const refunded = toMinor(refunds._sum.amount ?? 0);
  const ledgerCash = toMinor(ledgerSum._sum.cashEffect ?? 0);
  const stored = settlementOf(inv);
  const lines = await prisma.facility_invoicesLine.findMany({ where: { invoiceId } });
  const lineSum = lines.reduce((sum, l) => sum + toMinor(l.lineTotal), 0);
  const issuedOrLater = inv.status !== "DRAFT" && inv.status !== "VOID";
  const checks = {
    paidMatches: stored.paid === paid,
    refundedMatches: stored.refunded === refunded,
    ledgerCashMatches: ledgerCash === netPaid({ total: stored.total, paid, refunded }),
    totalMatchesLines: !issuedOrLater || stored.total === lineSum,
    statusMatches: !issuedOrLater || inv.status === settledStatus({ total: stored.total, paid, refunded }),
  };
  return { invoiceId, balanced: Object.values(checks).every(Boolean), checks, paid, refunded, ledgerCash };
}

/** Cash movement for a facility over a period, from the ledger and from the underlying records. */
export async function reconcileFacilityCash(facilityId: string, from: Date, to: Date) {
  const [ledgerSum, payments, refunds] = await Promise.all([
    prisma.facilityLedgerEntry.aggregate({ where: { facilityId, createdAt: { gte: from, lt: to } }, _sum: { cashEffect: true } }),
    prisma.facility_invoicesPayment.aggregate({ where: { facilityId, receivedAt: { gte: from, lt: to } }, _sum: { amount: true } }),
    prisma.facility_invoicesRefund.aggregate({ where: { facilityId, createdAt: { gte: from, lt: to } }, _sum: { amount: true } }),
  ]);
  const ledgerCash = toMinor(ledgerSum._sum.cashEffect ?? 0);
  const received = toMinor(payments._sum.amount ?? 0);
  const refunded = toMinor(refunds._sum.amount ?? 0);
  return { ledgerCash, received, refunded, netCash: received - refunded, balanced: ledgerCash === received - refunded };
}
