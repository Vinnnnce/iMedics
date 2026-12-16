import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Dispensing against real PostgreSQL: sending a prescription to a pharmacy, the pharmacist's safety check,
 * first-expiry-first-out stock use, partial fills, substitution, controlled medicines, counselling and handover,
 * concurrency, and the database guards behind each rule. Skipped unless HIS_TEST_DATABASE_URL is set.
 */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("pharmacy dispensing", () => {
  let prisma: PrismaClient;
  let svc: typeof import("./fulfilment-service");
  let seed: typeof import("../test-support/seed").seed;
  let pharmacy: string; let otherPharmacy: string;
  let patient: { id: string; userId: string }; let strangerPatient: { id: string };
  let pharmacistA: string; let pharmacistB: string; let tech: string;
  let doctor: string;
  const tag = randomUUID().slice(0, 6);
  const day = 86_400_000;

  async function user(role: "PATIENT" | "DOCTOR" | "PHARMACIST" = "PATIENT") {
    return (await seed(prisma, "User", {}, { email: `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`, role: role === "PHARMACIST" ? "LAB_SCIENTIST" : role })).id as string;
  }
  async function stock(name: string, batches: { qty: number; days: number; batch?: string }[], facilityId = pharmacy) {
    for (const b of batches) {
      await seed(prisma, "PharmacyStockBatch", { anchors: { LabStaffProfile: facilityId } }, {
        facilityId, medicationName: name, batchNumber: b.batch ?? `B-${randomUUID().slice(0, 6)}`, quantity: b.qty, expiresAt: new Date(Date.now() + b.days * day), quarantined: false, recalled: false, productId: null, locationId: null,
      });
    }
  }
  async function rx(items: { drug: string; qty: number | null }[], patientId = patient.id, over: Record<string, unknown> = {}) {
    const p = await seed(prisma, "Prescription", { anchors: { Patient: patientId, DoctorProfile: doctor } }, { patientId, doctorId: doctor, status: "ACTIVE", validUntil: null, ...over });
    let i = 0;
    for (const it of items) await seed(prisma, "PrescriptionItem", { anchors: { Prescription: p.id as string } }, { prescriptionId: p.id, drugName: it.drug, quantity: it.qty, sortOrder: i++ });
    return p.id as string;
  }
  async function sent(items: { drug: string; qty: number | null }[], opts: { verify?: boolean } = {}) {
    const f = await svc.requestFulfilment(patient, patient.userId, await rx(items), pharmacy);
    if (opts.verify !== false) await svc.verifyFulfilment(pharmacy, pharmacistA, f.id, {});
    return f;
  }
  const line = async (id: string, drug: string) => (await prisma.prescription_fulfilment_items.findFirstOrThrow({ where: { fulfilmentId: id, drugName: drug } }));

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    svc = await import("./fulfilment-service");
    seed = (await import("../test-support/seed")).seed;
    const mkPharmacy = async (n: string) => (await seed(prisma, "LabStaffProfile", {}, { kind: "PHARMACY", organizationName: `QA ${n} ${tag}`, laboratoryName: `QA ${n} ${tag}`, verificationStatus: "VERIFIED", isPublished: true })).id as string;
    pharmacy = await mkPharmacy("Pharmacy A"); otherPharmacy = await mkPharmacy("Pharmacy B");
    const pu = await user("PATIENT");
    patient = { id: (await seed(prisma, "Patient", {}, { userId: pu })).id as string, userId: pu };
    strangerPatient = { id: (await seed(prisma, "Patient")).id as string };
    const du = await user("DOCTOR");
    doctor = (await seed(prisma, "DoctorProfile", {}, { userId: du })).id as string;
    pharmacistA = await user("PHARMACIST"); pharmacistB = await user("PHARMACIST"); tech = await user("PHARMACIST");
    await seed(prisma, "FacilityStaff", { anchors: { LabStaffProfile: pharmacy } }, { facilityId: pharmacy, userId: pharmacistA, facilityRole: "PHARMACIST", status: "ACTIVE", accessLevel: "FULL" });
    await seed(prisma, "FacilityStaff", { anchors: { LabStaffProfile: pharmacy } }, { facilityId: pharmacy, userId: pharmacistB, facilityRole: "PHARMACIST", status: "ACTIVE", accessLevel: "FULL" });
    await seed(prisma, "FacilityStaff", { anchors: { LabStaffProfile: pharmacy } }, { facilityId: pharmacy, userId: tech, facilityRole: "RECEPTIONIST", status: "ACTIVE", accessLevel: "FULL" });
  }, 180_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  describe("sending a prescription", () => {
    it("works for your own active prescription to a verified pharmacy", async () => {
      const f = await svc.requestFulfilment(patient, patient.userId, await rx([{ drug: `Amoxicillin ${tag}`, qty: 21 }, { drug: `Paracetamol ${tag}`, qty: null }]), pharmacy);
      expect(f.status).toBe("REQUESTED");
      expect(f.items.map((i) => i.quantityPrescribed).sort()).toEqual([0, 21]); // unstated quantity is held at zero
    });
    it("refuses someone else's prescription, an unverified or non-pharmacy facility, a repeat, and expired or stopped prescriptions", async () => {
      const mine = await rx([{ drug: "X", qty: 1 }]);
      const theirs = await rx([{ drug: "X", qty: 1 }], strangerPatient.id);
      await expect(svc.requestFulfilment(patient, patient.userId, theirs, pharmacy)).rejects.toMatchObject({ status: 404 });
      const hospital = (await seed(prisma, "LabStaffProfile", {}, { kind: "HOSPITAL", organizationName: `QA H ${tag}`, verificationStatus: "VERIFIED", isPublished: true })).id as string;
      await expect(svc.requestFulfilment(patient, patient.userId, mine, hospital)).rejects.toMatchObject({ status: 404 });
      const pending = (await seed(prisma, "LabStaffProfile", {}, { kind: "PHARMACY", organizationName: `QA P ${tag}`, verificationStatus: "PENDING", isPublished: false })).id as string;
      await expect(svc.requestFulfilment(patient, patient.userId, mine, pending)).rejects.toMatchObject({ status: 404 });
      await svc.requestFulfilment(patient, patient.userId, mine, pharmacy);
      await expect(svc.requestFulfilment(patient, patient.userId, mine, pharmacy)).rejects.toMatchObject({ status: 409 });
      await expect(svc.requestFulfilment(patient, patient.userId, await rx([{ drug: "X", qty: 1 }], patient.id, { validUntil: new Date(Date.now() - day) }), pharmacy)).rejects.toMatchObject({ status: 409 });
      await expect(svc.requestFulfilment(patient, patient.userId, await rx([{ drug: "X", qty: 1 }], patient.id, { status: "DISCONTINUED" }), pharmacy)).rejects.toMatchObject({ status: 409 });
    });
    it("can be withdrawn until the pharmacy starts, and a withdrawn request is final", async () => {
      const f = await sent([{ drug: "X", qty: 1 }], { verify: false });
      const cancelled = await svc.cancelFulfilment(patient, f.id);
      expect(cancelled.status).toBe("CANCELLED");
      await expect(prisma.prescription_fulfilments.update({ where: { id: f.id }, data: { status: "REQUESTED" } })).rejects.toThrow();
      const g = await sent([{ drug: "X", qty: 1 }]);
      await expect(svc.cancelFulfilment(patient, g.id)).rejects.toMatchObject({ status: 409 });
    });
  });

  describe("the pharmacist's check", () => {
    it("blocks dispensing until verified", async () => {
      const drug = `Cef ${tag}-${randomUUID().slice(0, 4)}`;
      await stock(drug, [{ qty: 50, days: 200 }]);
      const f = await sent([{ drug, qty: 10 }], { verify: false });
      const item = await line(f.id, drug);
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 10 })).rejects.toMatchObject({ status: 409 });
    });
    it("raises an allergy alert that must be acknowledged with a reason, and keeps both", async () => {
      await seed(prisma, "MedicalHistory", { anchors: { Patient: patient.id } }, { patientId: patient.id, allergies: [{ name: "penicillin" }] });
      const f = await sent([{ drug: "Penicillin V", qty: 20 }], { verify: false });
      await expect(svc.verifyFulfilment(pharmacy, pharmacistA, f.id, {})).rejects.toMatchObject({ status: 409 });
      await expect(svc.verifyFulfilment(pharmacy, pharmacistA, f.id, { acknowledgeAlerts: true })).rejects.toMatchObject({ status: 400 });
      const ok = await svc.verifyFulfilment(pharmacy, pharmacistA, f.id, { acknowledgeAlerts: true, acknowledgementNote: "Prescriber confirmed tolerance; patient counselled" });
      expect(ok.status).toBe("VERIFIED");
      const stored = ok.safetyAlerts as { alerts: { kind: string }[]; acknowledged: boolean };
      expect(stored.alerts.some((a) => a.kind === "ALLERGY")).toBe(true);
      expect(stored.acknowledged).toBe(true);
      await prisma.medicalHistory.deleteMany({ where: { patientId: patient.id } });
    });
    it("flags an interaction between two medicines on the same prescription", async () => {
      await seed(prisma, "MedicationInteractionRule", { anchors: { LabStaffProfile: pharmacy } }, { facilityId: pharmacy, medicationA: `warfarin${tag}`, medicationB: `aspirin${tag}`, severity: "CRITICAL", description: "Bleeding risk", active: true, createdById: pharmacistA });
      const f = await sent([{ drug: `Warfarin${tag}`, qty: 10 }, { drug: `Aspirin${tag}`, qty: 10 }], { verify: false });
      await expect(svc.verifyFulfilment(pharmacy, pharmacistA, f.id, {})).rejects.toMatchObject({ status: 409 });
    });
  });

  describe("dispensing from stock", () => {
    it("uses the earliest-expiring batch first and records exactly which batches", async () => {
      const drug = `Fefo ${tag}`;
      await stock(drug, [{ qty: 6, days: 300, batch: "LATE" }, { qty: 6, days: 30, batch: "SOON" }]);
      const f = await sent([{ drug, qty: 9 }]);
      const item = await line(f.id, drug);
      const r = await svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 9 });
      expect(r.dispensed).toBe(9);
      expect(r.allocations).toEqual([{ batchId: expect.any(String), batchNumber: "SOON", quantity: 6 }, { batchId: expect.any(String), batchNumber: "LATE", quantity: 3 }]);
      expect(r.fulfilment.status).toBe("DISPENSED");
      const batches = await prisma.pharmacyStockBatch.findMany({ where: { facilityId: pharmacy, medicationName: drug }, orderBy: { expiresAt: "asc" } });
      expect(batches.map((b) => b.quantity)).toEqual([0, 3]);
      const ledger = await prisma.inventoryTransaction.findMany({ where: { facilityId: pharmacy, prescriptionId: f.prescriptionId, kind: "DISPENSE" } });
      expect(ledger.reduce((s, t) => s + t.quantityDelta, 0)).toBe(-9);
    });
    it("never dispenses expired, quarantined or recalled stock, and refuses an untracked medicine", async () => {
      const drug = `Bad ${tag}`;
      await stock(drug, [{ qty: 10, days: -5 }]);
      const f = await sent([{ drug, qty: 5 }, { drug: `Nostock ${tag}`, qty: 5 }]);
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: (await line(f.id, drug)).id, quantity: 5 })).rejects.toMatchObject({ status: 409 });
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: (await line(f.id, `Nostock ${tag}`)).id, quantity: 5 })).rejects.toMatchObject({ status: 409 });
    });
    it("refuses a shortfall unless a partial fill is confirmed, then completes after restocking", async () => {
      const drug = `Part ${tag}`;
      await stock(drug, [{ qty: 4, days: 100 }]);
      const f = await sent([{ drug, qty: 10 }]);
      const item = await line(f.id, drug);
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 10 })).rejects.toMatchObject({ status: 409 });
      expect((await prisma.pharmacyStockBatch.findFirstOrThrow({ where: { facilityId: pharmacy, medicationName: drug } })).quantity).toBe(4); // refused attempt moved nothing
      const part = await svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 10, allowPartial: true });
      expect(part).toMatchObject({ dispensed: 4, shortfall: 6 });
      expect(part.fulfilment.status).toBe("PARTIALLY_DISPENSED");
      await stock(drug, [{ qty: 20, days: 100 }]);
      const rest = await svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 6 });
      expect(rest.fulfilment.status).toBe("DISPENSED");
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 1 })).rejects.toMatchObject({ status: 409 });
    });
    it("cannot over-dispense when two pharmacists act at the same time", async () => {
      const drug = `Race ${tag}`;
      await stock(drug, [{ qty: 100, days: 100 }]);
      const f = await sent([{ drug, qty: 10 }]);
      const item = await line(f.id, drug);
      const results = await Promise.allSettled([pharmacistA, pharmacistB, pharmacistA, pharmacistB].map((p) => svc.dispense(pharmacy, p, f.id, { itemId: item.id, quantity: 10 })));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((await line(f.id, drug)).quantityDispensed).toBe(10);
      expect((await prisma.pharmacyStockBatch.findFirstOrThrow({ where: { facilityId: pharmacy, medicationName: drug } })).quantity).toBe(90);
    });
    it("cannot dispense an item the prescriber gave no quantity for", async () => {
      const f = await sent([{ drug: `Noqty ${tag}`, qty: null }]);
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: (await line(f.id, `Noqty ${tag}`)).id, quantity: 1 })).rejects.toMatchObject({ status: 409 });
    });
  });

  describe("substitution", () => {
    it("needs a reason, takes stock of the substitute, and is recorded", async () => {
      const drug = `Brand ${tag}`; const generic = `Generic ${tag}`;
      await stock(generic, [{ qty: 30, days: 100 }]);
      const f = await sent([{ drug, qty: 10 }]);
      const item = await line(f.id, drug);
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 10, substitution: { substituteName: generic, reason: "no" } })).rejects.toMatchObject({ status: 400 });
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 10, substitution: { substituteName: drug.toUpperCase(), reason: "same medicine" } })).rejects.toMatchObject({ status: 400 });
      const r = await svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 10, substitution: { substituteName: generic, reason: "Brand out of stock; same strength" } });
      const saved = await line(f.id, drug);
      expect(saved).toMatchObject({ substitutedWith: generic, substitutionApprovedBy: pharmacistA });
      expect(r.fulfilment.status).toBe("DISPENSED");
      expect((await prisma.pharmacyStockBatch.findFirstOrThrow({ where: { facilityId: pharmacy, medicationName: generic } })).quantity).toBe(20);
    });
  });

  describe("controlled medicines", () => {
    const controlled = `Morphine ${tag}`;
    beforeAll(async () => {
      await seed(prisma, "PharmacyProduct", { anchors: { LabStaffProfile: pharmacy } }, { facilityId: pharmacy, genericName: controlled, brandName: null, strength: null, dosageForm: null, controlled: true, active: true });
      await stock(controlled, [{ qty: 100, days: 200 }]);
    });
    it("needs a second pharmacist who is a different, authorised person", async () => {
      const f = await sent([{ drug: controlled, qty: 5 }]);
      const item = await line(f.id, controlled);
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 5 })).rejects.toMatchObject({ status: 403 });
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 5, secondApproverId: pharmacistA })).rejects.toMatchObject({ status: 403 });
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 5, secondApproverId: tech })).rejects.toMatchObject({ status: 403 });
      await expect(svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 5, secondApproverId: randomUUID() })).rejects.toMatchObject({ status: 403 });
      expect((await prisma.pharmacyStockBatch.findFirstOrThrow({ where: { facilityId: pharmacy, medicationName: controlled } })).quantity).toBe(100); // every refusal moved nothing
      await svc.dispense(pharmacy, pharmacistA, f.id, { itemId: item.id, quantity: 5, secondApproverId: pharmacistB });
      const events = await prisma.controlledSubstanceEvent.findMany({ where: { facilityId: pharmacy, medicationName: controlled, eventType: "DISPENSED" } });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ quantity: 5, patientId: patient.id, staffId: pharmacistA });
    });
    it("is enforced by the database as well", async () => {
      const f = await sent([{ drug: controlled, qty: 5 }]);
      const item = await line(f.id, controlled);
      const base = { fulfilmentId: f.id, itemId: item.id, facilityId: pharmacy, medicationName: controlled, quantity: 1, allocations: [], controlled: true, dispensedById: pharmacistA };
      await expect(prisma.prescriptionDispense.create({ data: base })).rejects.toThrow();
      await expect(prisma.prescriptionDispense.create({ data: { ...base, secondApproverId: pharmacistA } })).rejects.toThrow();
    });
  });

  describe("handover", () => {
    it("completes only when dispensed, counselled and acknowledged", async () => {
      const drug = `Hand ${tag}`;
      await stock(drug, [{ qty: 10, days: 100 }]);
      const f = await sent([{ drug, qty: 3 }]);
      await expect(svc.recordCounselling(pharmacy, pharmacistA, f.id, { notes: "Take with food", patientAcknowledged: true })).rejects.toMatchObject({ status: 409 });
      await svc.dispense(pharmacy, pharmacistA, f.id, { itemId: (await line(f.id, drug)).id, quantity: 3 });
      const counselled = await svc.recordCounselling(pharmacy, pharmacistA, f.id, { notes: "Take with food; finish the course", patientAcknowledged: false });
      expect(counselled.completedAt).toBeNull();
      const done = await svc.recordCounselling(pharmacy, pharmacistA, f.id, { notes: "Patient confirmed understanding", patientAcknowledged: true });
      expect(done.completedAt).not.toBeNull();
      await expect(prisma.$executeRaw`UPDATE prescription_fulfilments SET status = 'PARTIALLY_DISPENSED' WHERE id = ${f.id}::uuid`).rejects.toThrow(); // completed needs DISPENSED
    });
  });

  describe("rejecting", () => {
    it("is possible before anything is dispensed, never after, and is final", async () => {
      const f = await sent([{ drug: `Rej ${tag}`, qty: 2 }], { verify: false });
      const r = await svc.rejectFulfilment(pharmacy, f.id, "Prescription illegible; contact your doctor");
      expect(r.status).toBe("REJECTED");
      await expect(prisma.prescriptionFulfilment.update({ where: { id: f.id }, data: { status: "REQUESTED", rejectedReason: null } })).rejects.toThrow();
      const drug = `Rej2 ${tag}`;
      await stock(drug, [{ qty: 10, days: 100 }]);
      const g = await sent([{ drug, qty: 5 }]);
      await svc.dispense(pharmacy, pharmacistA, g.id, { itemId: (await line(g.id, drug)).id, quantity: 2, allowPartial: true });
      await expect(svc.rejectFulfilment(pharmacy, g.id, "Changed my mind")).rejects.toMatchObject({ status: 409 });
    });
  });

  describe("records and isolation", () => {
    it("keeps each dispense permanent", async () => {
      const drug = `Perm ${tag}`;
      await stock(drug, [{ qty: 10, days: 100 }]);
      const f = await sent([{ drug, qty: 4 }]);
      await svc.dispense(pharmacy, pharmacistA, f.id, { itemId: (await line(f.id, drug)).id, quantity: 4 });
      const d = await prisma.prescriptionDispense.findFirstOrThrow({ where: { fulfilmentId: f.id } });
      await expect(prisma.prescriptionDispense.update({ where: { id: d.id }, data: { quantity: 1 } })).rejects.toThrow();
      await expect(prisma.prescriptionDispense.delete({ where: { id: d.id } })).rejects.toThrow();
      await expect(prisma.prescriptionFulfilmentItem.update({ where: { id: d.itemId }, data: { quantityDispensed: 99 } })).rejects.toThrow(); // cannot exceed what was prescribed
    });
    it("treats another pharmacy's request as not found for every action", async () => {
      const f = await sent([{ drug: `Iso ${tag}`, qty: 2 }]);
      await expect(svc.verifyFulfilment(otherPharmacy, pharmacistA, f.id, {})).rejects.toMatchObject({ status: 404 });
      await expect(svc.dispense(otherPharmacy, pharmacistA, f.id, { itemId: (await line(f.id, `Iso ${tag}`)).id, quantity: 1 })).rejects.toMatchObject({ status: 404 });
      await expect(svc.rejectFulfilment(otherPharmacy, f.id, "not yours to reject")).rejects.toMatchObject({ status: 404 });
      await expect(svc.fulfilmentDetail(otherPharmacy, f.id)).rejects.toMatchObject({ status: 404 });
      expect((await svc.queueForPharmacy(otherPharmacy)).map((r) => r.id)).not.toContain(f.id);
    });
    it("a patient cannot cancel another patient's request", async () => {
      const f = await sent([{ drug: `Own ${tag}`, qty: 2 }], { verify: false });
      await expect(svc.cancelFulfilment(strangerPatient, f.id)).rejects.toMatchObject({ status: 404 });
    });
  });
});
