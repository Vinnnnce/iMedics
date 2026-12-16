import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Billing against a real PostgreSQL database: numbering, state rules, money correctness under
 * concurrency, idempotent replays, append-only records, database check constraints, facility
 * isolation, and reconciliation of invoices and facility cash to their source events.
 *
 * Skipped unless HIS_TEST_DATABASE_URL points at a migrated, disposable database.
 */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("billing and revenue cycle", () => {
  let prisma: PrismaClient;
  let svc: typeof import("./service");
  let facilityA: string;
  let facilityB: string;
  let patientId: string;
  const actor = randomUUID();
  const line = (description: string, quantity: number, unitPrice: number, discount = 0) => ({ description, quantity, unitPrice, discount });

  async function issued(facilityId: string, ...lines: ReturnType<typeof line>[]) {
    const draft = await svc.createDraftInvoice(facilityId, actor, { patientId, lines });
    return svc.issueInvoice(facilityId, actor, draft.id);
  }

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    svc = await import("./service");
    const { seed } = await import("../test-support/seed");
    facilityA = (await seed(prisma, "LabStaffProfile", {}, { kind: "HOSPITAL", organizationName: `QA Billing A ${randomUUID().slice(0, 6)}` })).id;
    facilityB = (await seed(prisma, "LabStaffProfile", {}, { kind: "HOSPITAL", organizationName: `QA Billing B ${randomUUID().slice(0, 6)}` })).id;
    patientId = (await seed(prisma, "Patient")).id;
  }, 120_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  it("drafts, then issues with a gapless per-facility number and a ledger entry", async () => {
    const draft = await svc.createDraftInvoice(facilityA, actor, { patientId, lines: [line("Consultation", 1, 500000), line("Dressing", 2, 150000, 50000)] });
    expect(draft.status).toBe("DRAFT");
    expect(draft.invoiceNumber).toMatch(/^DRAFT-/);
    // Columns hold naira; the service works in kobo (750000 kobo = 7,500.00).
    expect(draft.total.toString()).toBe("7500");

    const inv = await svc.issueInvoice(facilityA, actor, draft.id);
    expect(inv.status).toBe("ISSUED");
    expect(inv.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    const entries = await prisma.facility_ledger_entries.findMany({ where: { invoiceId: inv.id } });
    expect(entries.map((e) => e.entryType)).toEqual(["INVOICE_ISSUED"]);
    expect(entries[0].cashEffect.toString()).toBe("0");

    await expect(svc.issueInvoice(facilityA, actor, draft.id)).rejects.toMatchObject({ status: 409, code: "NOT_DRAFT" });
  });

  it("rejects invalid input before touching the database", async () => {
    await expect(svc.createDraftInvoice(facilityA, actor, { patientId, lines: [] })).rejects.toMatchObject({ status: 400, code: "NO_LINES" });
    await expect(svc.createDraftInvoice(facilityA, actor, { patientId, lines: [line("x", 1, 100, 200)] })).rejects.toMatchObject({ status: 400, code: "LINE_DISCOUNT" });
  });

  it("freezes lines once issued (enforced by the database, not just the service)", async () => {
    const inv = await issued(facilityA, line("Lab panel", 1, 100000));
    await expect(prisma.facility_invoice_lines.updateMany({ where: { invoiceId: inv.id }, data: { quantity: 9 } })).rejects.toThrow();
    await expect(prisma.facility_invoice_lines.create({
      data: { invoiceId: inv.id, facilityId: facilityA, description: "Sneaky", quantity: 1, unitPrice: "1.00", lineTotal: "1.00" },
    })).rejects.toThrow();
    await expect(prisma.facility_invoice_lines.deleteMany({ where: { invoiceId: inv.id } })).rejects.toThrow();
  });

  it("settles through partial and full payments with sequential receipts, and refuses overpayment", async () => {
    const inv = await issued(facilityA, line("Surgery", 1, 1000000));
    const first = await svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 400000, method: "CASH" });
    expect(first.invoice.status).toBe("PARTIALLY_PAID");
    expect(first.payment.receiptNumber).toMatch(/^RCT-\d{4}-\d{6}$/);
    await expect(svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 600001, method: "CASH" })).rejects.toMatchObject({ status: 409, code: "OVERPAYMENT" });
    const second = await svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 600000, method: "POS", reference: "POS-77" });
    expect(second.invoice.status).toBe("PAID");
    expect(second.payment.receiptNumber).not.toBe(first.payment.receiptNumber);
    await expect(svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 1, method: "CASH" })).rejects.toMatchObject({ code: "OVERPAYMENT" });
  });

  it("will not take payment on a draft or a void invoice", async () => {
    const draft = await svc.createDraftInvoice(facilityA, actor, { patientId, lines: [line("x", 1, 100)] });
    await expect(svc.recordPayment(facilityA, actor, { invoiceId: draft.id, amount: 100, method: "CASH" })).rejects.toMatchObject({ code: "NOT_ISSUED" });
    await svc.voidInvoice(facilityA, actor, draft.id, "Raised in error");
    await expect(svc.recordPayment(facilityA, actor, { invoiceId: draft.id, amount: 100, method: "CASH" })).rejects.toMatchObject({ code: "VOID" });
    expect(await prisma.facilityLedgerEntry.count({ where: { invoiceId: draft.id } })).toBe(0);
  });

  it("replays an idempotent payment without charging twice, and rejects key reuse for a different payment", async () => {
    const inv = await issued(facilityA, line("Scan", 1, 300000));
    const key = `idem-${randomUUID()}`;
    const a = await svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 100000, method: "CARD", idempotencyKey: key });
    const b = await svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 100000, method: "CARD", idempotencyKey: key });
    expect(b.replayed).toBe(true);
    expect(b.payment.id).toBe(a.payment.id);
    const fresh = await prisma.facility_invoices.findUniqueOrThrow({ where: { id: inv.id } });
    expect(fresh.amountPaid.toString()).toBe("1000");
    await expect(svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 50000, method: "CARD", idempotencyKey: key })).rejects.toMatchObject({ status: 409 });
  });

  it("never over-collects when cashiers pay the same invoice at the same time", async () => {
    const inv = await issued(facilityA, line("Admission deposit", 1, 100000));
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 40000, method: "CASH" })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    const fresh = await prisma.facility_invoices.findUniqueOrThrow({ where: { id: inv.id } });
    expect(fresh.amountPaid.toString()).toBe("800");
    expect((await svc.reconcileInvoice(facilityA, inv.id)).balanced).toBe(true);
  });

  it("refunds up to what was paid, reopens the balance, and blocks voiding while money is held", async () => {
    const inv = await issued(facilityA, line("Procedure", 1, 200000));
    const { payment } = await svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 200000, method: "BANK_TRANSFER", reference: "TRF-1" });
    await expect(svc.refundPayment(facilityA, actor, { invoiceId: inv.id, paymentId: payment.id, amount: 200001, reason: "x" })).rejects.toMatchObject({ code: "OVER_REFUND" });

    const partial = await svc.refundPayment(facilityA, actor, { invoiceId: inv.id, paymentId: payment.id, amount: 50000, reason: "Service not performed" });
    expect(partial.invoice.status).toBe("PARTIALLY_PAID");
    await expect(svc.voidInvoice(facilityA, actor, inv.id, "mistake")).rejects.toMatchObject({ status: 409, code: "HAS_PAYMENTS" });
    await expect(svc.refundPayment(facilityA, actor, { invoiceId: inv.id, paymentId: payment.id, amount: 150001, reason: "x" })).rejects.toMatchObject({ code: "OVER_REFUND" });

    await svc.refundPayment(facilityA, actor, { invoiceId: inv.id, paymentId: payment.id, amount: 150000, reason: "Cancelled" });
    const voided = await svc.voidInvoice(facilityA, actor, inv.id, "Cancelled after refund");
    expect(voided.status).toBe("VOID");
    const rec = await svc.reconcileInvoice(facilityA, inv.id);
    expect(rec).toMatchObject({ balanced: true, paid: 200000, refunded: 200000, ledgerCash: 0 });
  });

  it("keeps payments, refunds and the ledger append-only", async () => {
    const inv = await issued(facilityA, line("Review", 1, 10000));
    const { payment } = await svc.recordPayment(facilityA, actor, { invoiceId: inv.id, amount: 10000, method: "CASH" });
    await expect(prisma.facility_invoicesPayment.update({ where: { id: payment.id }, data: { amount: "1.00" } })).rejects.toThrow();
    await expect(prisma.facility_invoicesPayment.delete({ where: { id: payment.id } })).rejects.toThrow();
    const entry = await prisma.facilityLedgerEntry.findFirstOrThrow({ where: { invoiceId: inv.id } });
    await expect(prisma.facilityLedgerEntry.update({ where: { id: entry.id }, data: { amount: "0.01" } })).rejects.toThrow();
    await expect(prisma.facilityLedgerEntry.deleteMany({ where: { invoiceId: inv.id } })).rejects.toThrow();
  });

  it("enforces money rules in the database too", async () => {
    const inv = await issued(facilityA, line("Check", 1, 5000));
    await expect(prisma.$executeRaw`UPDATE facility_invoices SET amount_refunded = 10, amount_paid = 0 WHERE id = ${inv.id}::uuid`).rejects.toThrow();
    await expect(prisma.$executeRaw`UPDATE facility_invoices SET total = 1 WHERE id = ${inv.id}::uuid`).rejects.toThrow();
    await expect(prisma.facility_invoicesPayment.create({
      data: { invoiceId: inv.id, facilityId: facilityA, amount: "0", method: "CASH", receiptNumber: `RCT-X-${randomUUID()}`, receivedById: actor },
    })).rejects.toThrow();
  });

  it("treats another facility's invoice as not found for every action", async () => {
    const inv = await issued(facilityA, line("Private", 1, 1000));
    await expect(svc.issueInvoice(facilityB, actor, inv.id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.recordPayment(facilityB, actor, { invoiceId: inv.id, amount: 100, method: "CASH" })).rejects.toMatchObject({ status: 404 });
    await expect(svc.voidInvoice(facilityB, actor, inv.id, "x")).rejects.toMatchObject({ status: 404 });
    await expect(svc.reconcileInvoice(facilityB, inv.id)).rejects.toMatchObject({ status: 404 });
  });

  it("numbers invoices independently per facility", async () => {
    const a = await issued(facilityA, line("n", 1, 100));
    const b = await issued(facilityB, line("n", 1, 100));
    expect(b.invoiceNumber).toBe(`INV-${new Date().getUTCFullYear()}-000001`);
    expect(Number(a.invoiceNumber.slice(-6))).toBeGreaterThan(1);
  });

  it("only offers patients already linked to the billing facility", async () => {
    const { seed } = await import("../test-support/seed");
    const { searchBillablePatients } = await import("./patients");
    const tag = randomUUID().slice(0, 6);
    const seen = await seed(prisma, "Patient", {}, { firstName: `Seen${tag}`, lastName: "Linked" });
    const elsewhere = await seed(prisma, "Patient", {}, { firstName: `Else${tag}`, lastName: "Linked" });
    await seed(prisma, "Encounter", { anchors: { LabStaffProfile: facilityA, Patient: seen.id as string } }, { facilityId: facilityA, patientId: seen.id });
    await seed(prisma, "Encounter", { anchors: { LabStaffProfile: facilityB, Patient: elsewhere.id as string } }, { facilityId: facilityB, patientId: elsewhere.id });
    const forA = (await searchBillablePatients(facilityA, "Linked")).map((p) => p.id);
    expect(forA).toContain(seen.id);
    expect(forA).not.toContain(elsewhere.id);
    expect((await searchBillablePatients(facilityB, "Linked")).map((p) => p.id)).toContain(elsewhere.id);
    expect((await searchBillablePatients(facilityA, `seen${tag}`)).map((p) => p.id)).toContain(seen.id); // case-insensitive
  });

  it("reconciles facility cash to the ledger for a period", async () => {
    const from = new Date(Date.now() - 86_400_000);
    const to = new Date(Date.now() + 86_400_000);
    const cash = await svc.reconcileFacilityCash(facilityA, from, to);
    expect(cash.balanced).toBe(true);
    expect(cash.netCash).toBe(cash.ledgerCash);
    expect(cash.received).toBeGreaterThan(0);
  });
});
