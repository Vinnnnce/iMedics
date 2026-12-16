import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Governed duplicate review against real PostgreSQL: pairs are unique and ordered, decisions are final
 * and attributable (database-enforced), facilities cannot decide each other's reviews, and nothing in a
 * decision touches either patient's records.
 *
 * Skipped unless HIS_TEST_DATABASE_URL points at a migrated, disposable database.
 */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("master patient index: duplicate review", () => {
  let prisma: PrismaClient;
  let svc: typeof import("./duplicate-review");
  let facilityA: string;
  let facilityB: string;
  const registrar = randomUUID();
  const reviewer = randomUUID();

  async function newPair() {
    const { seed } = await import("../test-support/seed");
    const a = (await seed(prisma, "Patient")).id;
    const b = (await seed(prisma, "Patient")).id;
    return { existing: a, incoming: b, pair: svc.orderedPair(a, b) };
  }

  async function flagged() {
    const p = await newPair();
    await prisma.$transaction((tx) => svc.recordDuplicateReviews(tx, facilityA, p.incoming, [{ id: p.existing, score: 0.8234, reasons: ["Same date of birth", "Same phone"] }], registrar));
    const review = await prisma.patient_duplicate_reviews.findFirstOrThrow({ where: { facilityId: facilityA, patientAId: p.pair[0], patientBId: p.pair[1] } });
    return { ...p, review };
  }

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    svc = await import("./duplicate-review");
    const { seed } = await import("../test-support/seed");
    facilityA = (await seed(prisma, "LabStaffProfile", {}, { kind: "HOSPITAL", organizationName: `QA MPI A ${randomUUID().slice(0, 6)}` })).id;
    facilityB = (await seed(prisma, "LabStaffProfile", {}, { kind: "HOSPITAL", organizationName: `QA MPI B ${randomUUID().slice(0, 6)}` })).id;
  }, 120_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  it("records a flagged pair as PENDING, once, however many times registration repeats it", async () => {
    const { review, existing, incoming } = await flagged();
    expect(review.status).toBe("PENDING");
    expect(review.score.toString()).toBe("0.823");
    expect(review.reasons).toEqual(["Same date of birth", "Same phone"]);
    expect(review.patientAId < review.patientBId).toBe(true);
    await prisma.$transaction((tx) => svc.recordDuplicateReviews(tx, facilityA, existing, [{ id: incoming, score: 0.9, reasons: ["x"] }], registrar));
    expect(await prisma.patient_duplicate_reviews.count({ where: { facilityId: facilityA, patientAId: review.patientAId, patientBId: review.patientBId } })).toBe(1);
  });

  it("cannot store a pair the wrong way round (database check)", async () => {
    const { pair } = await newPair();
    await expect(prisma.patient_duplicate_reviews.create({
      data: { facilityId: facilityA, patientAId: pair[1], patientBId: pair[0], score: "0.700", reasons: [], detectedById: registrar },
    })).rejects.toThrow();
  });

  it("decides NOT_DUPLICATE and then refuses any change to that decision", async () => {
    const { review } = await flagged();
    const decided = await svc.decideDuplicateReview(facilityA, review.id, reviewer, { decision: "NOT_DUPLICATE", note: "Different people with the same name" }, { actorMayReviewOwnFlags: false });
    expect(decided).toMatchObject({ status: "NOT_DUPLICATE", decidedById: reviewer, survivorPatientId: null });
    await expect(svc.decideDuplicateReview(facilityA, review.id, reviewer, { decision: "NOT_DUPLICATE" }, { actorMayReviewOwnFlags: false })).rejects.toMatchObject({ status: 409 });
    await expect(prisma.patient_duplicate_reviews.update({ where: { id: review.id }, data: { status: "PENDING", decidedById: null, decidedAt: null } })).rejects.toThrow();
    await expect(prisma.patient_duplicate_reviews.delete({ where: { id: review.id } })).rejects.toThrow();
  });

  it("confirms a duplicate only with a surviving record from the pair and a reason", async () => {
    const { review, pair } = await flagged();
    const stranger = randomUUID();
    await expect(svc.decideDuplicateReview(facilityA, review.id, reviewer, { decision: "CONFIRMED_DUPLICATE", survivorPatientId: stranger, note: "Same person confirmed by ID" }, { actorMayReviewOwnFlags: false })).rejects.toMatchObject({ status: 400 });
    await expect(svc.decideDuplicateReview(facilityA, review.id, reviewer, { decision: "CONFIRMED_DUPLICATE", survivorPatientId: pair[0], note: "short" }, { actorMayReviewOwnFlags: false })).rejects.toMatchObject({ status: 400 });
    const ok = await svc.decideDuplicateReview(facilityA, review.id, reviewer, { decision: "CONFIRMED_DUPLICATE", survivorPatientId: pair[0], note: "Identity number and DOB match exactly" }, { actorMayReviewOwnFlags: false });
    expect(ok).toMatchObject({ status: "CONFIRMED_DUPLICATE", survivorPatientId: pair[0] });
  });

  it("enforces the survivor rule in the database as well", async () => {
    const { review } = await flagged();
    await expect(prisma.$executeRaw`UPDATE patient_duplicate_reviews SET status = 'CONFIRMED_DUPLICATE', decided_by_id = ${reviewer}::uuid, decided_at = now(), survivor_patient_id = ${randomUUID()}::uuid WHERE id = ${review.id}::uuid`).rejects.toThrow();
    await expect(prisma.$executeRaw`UPDATE patient_duplicate_reviews SET status = 'NOT_DUPLICATE' WHERE id = ${review.id}::uuid`).rejects.toThrow();
  });

  it("makes the person who flagged a pair hand its review to someone else, unless they administer the facility", async () => {
    const { review } = await flagged();
    await expect(svc.decideDuplicateReview(facilityA, review.id, registrar, { decision: "NOT_DUPLICATE" }, { actorMayReviewOwnFlags: false })).rejects.toMatchObject({ status: 400 });
    const ok = await svc.decideDuplicateReview(facilityA, review.id, registrar, { decision: "NOT_DUPLICATE" }, { actorMayReviewOwnFlags: true });
    expect(ok.status).toBe("NOT_DUPLICATE");
  });

  it("treats another facility's review as not found, and leaves it undecided", async () => {
    const { review } = await flagged();
    await expect(svc.decideDuplicateReview(facilityB, review.id, reviewer, { decision: "NOT_DUPLICATE" }, { actorMayReviewOwnFlags: false })).rejects.toMatchObject({ status: 404 });
    expect((await prisma.patient_duplicate_reviews.findUniqueOrThrow({ where: { id: review.id } })).status).toBe("PENDING");
  });

  it("never alters either patient's record", async () => {
    const { review, pair } = await flagged();
    const before = JSON.stringify(await prisma.patient.findMany({ where: { id: { in: [...pair] } }, orderBy: { id: "asc" } }));
    await svc.decideDuplicateReview(facilityA, review.id, reviewer, { decision: "CONFIRMED_DUPLICATE", survivorPatientId: pair[1], note: "Confirmed against national ID" }, { actorMayReviewOwnFlags: false });
    expect(JSON.stringify(await prisma.patient.findMany({ where: { id: { in: [...pair] } }, orderBy: { id: "asc" } }))).toBe(before);
  });
});
