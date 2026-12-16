import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { conflict, notFound } from "@/lib/errors";
import { allergenNames, checkAllergy, checkInteractions, type MedicationSafetyAlert } from "@/lib/his/medication-safety";
import { effectivePermissions } from "@/lib/facility-auth";
import { dispenseFefo } from "./ledger";
import {
  assertAlertsAcknowledged, assertCanCancel, assertCanCounsel, assertCanDispense, assertCanReject, assertCanVerify, assertControlledApproval,
  assertPrescriptionFillable, dedupeAlerts, statusAfterDispense, validateSubstitution, type FulfilmentStatus, type SubstitutionInput,
} from "./fulfilment";

/**
 * Filling a prescription at a pharmacy (blueprint §4 medication management, §8.3). Every function is scoped to
 * one facility, runs in one transaction that row-locks the request, and leaves permission checks and HTTP audit
 * to the route. Stock moves only through the existing first-expiry-first-out ledger, so stock counts and the
 * dispense record can never disagree.
 */
type Tx = Prisma.TransactionClient;

async function lockFulfilment(tx: Tx, facilityId: string, id: string) {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM prescription_fulfilments WHERE id = ${id}::uuid AND facility_id = ${facilityId}::uuid FOR UPDATE`;
  if (locked.length === 0) throw notFound("Request not found");
  return tx.prescription_fulfilments.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { createdAt: "asc" } } } });
}

/** A patient sends one of their prescriptions to a verified pharmacy. That act is the patient's consent for the pharmacy to see it. */
export async function requestFulfilment(patient: { id: string }, patientUserId: string, prescriptionId: string, pharmacyId: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const prescription = await tx.prescription.findFirst({ where: { id: prescriptionId, patientId: patient.id }, include: { items: { orderBy: { sortOrder: "asc" } } } });
    if (!prescription) throw notFound("Prescription not found");
    assertPrescriptionFillable(prescription, now);
    if (prescription.items.length === 0) throw conflict("This prescription has no items");
    const pharmacy = await tx.labStaffProfile.findFirst({ where: { id: pharmacyId, kind: "PHARMACY", verificationStatus: "VERIFIED" }, select: { id: true } });
    if (!pharmacy) throw notFound("Pharmacy not found");
    const existing = await tx.prescription_fulfilments.findUnique({ where: { facilityId_prescriptionId: { facilityId: pharmacyId, prescriptionId } }, select: { id: true, status: true } });
    if (existing) throw conflict(existing.status === "CANCELLED" || existing.status === "REJECTED"
      ? "This pharmacy already closed a request for this prescription; choose another pharmacy or ask your doctor"
      : "You have already sent this prescription to that pharmacy");
    return tx.prescription_fulfilments.create({
      data: {
        facilityId: pharmacyId, prescriptionId, patientId: patient.id, requestedById: patientUserId,
        items: { create: prescription.items.map((i) => ({ facilityId: pharmacyId, prescriptionItemId: i.id, drugName: i.drugName, quantityPrescribed: i.quantity ?? 0 })) },
      },
      include: { items: true },
    });
  });
}

export async function cancelFulfilment(patient: { id: string }, fulfilmentId: string) {
  return prisma.$transaction(async (tx) => {
    const f = await tx.prescription_fulfilments.findFirst({ where: { id: fulfilmentId, patientId: patient.id }, select: { id: true, facilityId: true } });
    if (!f) throw notFound("Request not found");
    const locked = await lockFulfilment(tx, f.facilityId, f.id);
    assertCanCancel(locked.status);
    return tx.prescription_fulfilments.update({ where: { id: f.id }, data: { status: "CANCELLED" } });
  });
}

/** Allergy and interaction alerts for every item, against the patient's record and their other active prescriptions. */
export async function safetyAlertsFor(tx: Tx, facilityId: string, patientId: string, prescriptionId: string, drugNames: readonly string[]) {
  const [history, rules, others] = await Promise.all([
    tx.medicalHistory.findFirst({ where: { patientId }, orderBy: { createdAt: "desc" }, select: { allergies: true } }),
    tx.medicationInteractionRule.findMany({ where: { facilityId, active: true } }),
    tx.prescriptionItem.findMany({ where: { prescription: { patientId, status: "ACTIVE", id: { not: prescriptionId } } }, select: { drugName: true } }),
  ]);
  const otherNames = [...new Set(others.map((o) => o.drugName))];
  const alerts: (MedicationSafetyAlert & { drug: string })[] = [];
  for (const drug of drugNames) {
    const allergy = checkAllergy(drug, history?.allergies);
    if (allergy) alerts.push({ ...allergy, drug });
    // Against the patient's other medicines, and against the rest of this same prescription.
    const against = [...otherNames, ...drugNames.filter((d) => d !== drug)];
    for (const a of checkInteractions(drug, against, rules)) alerts.push({ ...a, drug });
  }
  return { alerts: dedupeAlerts(alerts), allergens: allergenNames(history?.allergies) };
}

export interface VerifyInput { notes?: string; acknowledgeAlerts?: boolean; acknowledgementNote?: string }

export async function verifyFulfilment(facilityId: string, actorId: string, id: string, input: VerifyInput) {
  return prisma.$transaction(async (tx) => {
    const f = await lockFulfilment(tx, facilityId, id);
    assertCanVerify(f.status);
    const { alerts } = await safetyAlertsFor(tx, facilityId, f.patientId, f.prescriptionId, f.items.map((i) => i.drugName));
    assertAlertsAcknowledged(alerts, !!input.acknowledgeAlerts, input.acknowledgementNote);
    return tx.prescription_fulfilments.update({
      where: { id },
      data: {
        status: "VERIFIED", verifiedById: actorId, verifiedAt: new Date(), verificationNotes: input.notes?.trim() || null,
        safetyAlerts: { alerts, acknowledged: alerts.length > 0, note: input.acknowledgementNote?.trim() ?? null } as unknown as Prisma.InputJsonValue,
      },
      include: { items: true },
    });
  });
}

export async function rejectFulfilment(facilityId: string, id: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const f = await lockFulfilment(tx, facilityId, id);
    assertCanReject(f.status, f.items.some((i) => i.quantityDispensed > 0));
    return tx.prescription_fulfilments.update({ where: { id }, data: { status: "REJECTED", rejectedReason: reason.trim() } });
  });
}

export interface DispenseInput {
  itemId: string;
  quantity: number;
  substitution?: SubstitutionInput;
  /** Dispense what stock allows instead of refusing when there is not enough. */
  allowPartial?: boolean;
  secondApproverId?: string | null;
}

async function approverAuthorised(tx: Tx, facilityId: string, userId: string) {
  const facility = await tx.labStaffProfile.findUnique({ where: { id: facilityId }, select: { userId: true } });
  if (facility?.userId === userId) return true;
  const m = await tx.facilityStaff.findFirst({
    where: { facilityId, userId, status: "ACTIVE" },
    select: { facilityRole: true, accessLevel: true, permissionOverrides: true },
  });
  return !!m && effectivePermissions(m).includes("REVIEW_MEDICATIONS");
}

export async function dispense(facilityId: string, actorId: string, id: string, input: DispenseInput) {
  return prisma.$transaction(async (tx) => {
    const f = await lockFulfilment(tx, facilityId, id);
    const item = f.items.find((i) => i.id === input.itemId);
    if (!item) throw notFound("Item not found on this request");
    assertCanDispense(f.status, item, input.quantity);
    if (input.substitution) validateSubstitution(item.drugName, input.substitution);

    const medicationName = input.substitution?.substituteName.trim() ?? item.substitutedWith ?? item.drugName;
    const controlled = !!(await tx.pharmacyProduct.findFirst({
      where: { facilityId, controlled: true, active: true, OR: [{ genericName: { equals: medicationName, mode: "insensitive" } }, { brandName: { equals: medicationName, mode: "insensitive" } }] },
      select: { id: true },
    }));
    const secondOk = input.secondApproverId ? await approverAuthorised(tx, facilityId, input.secondApproverId) : false;
    assertControlledApproval({ controlled, dispenserId: actorId, secondApproverId: input.secondApproverId, secondApproverAuthorised: secondOk });

    const result = await dispenseFefo(tx, { facilityId, medicationName, quantity: input.quantity, actorId, prescriptionId: f.prescriptionId, reason: `Dispensed against prescription (request ${f.id.slice(0, 8)})` });
    if (!result.tracked) throw conflict(`No stock is recorded for ${medicationName}. Receive stock before dispensing.`);
    const dispensed = input.quantity - result.shortfall;
    if (dispensed <= 0) throw conflict(`${medicationName} is out of stock, expired, quarantined or recalled`);
    if (result.shortfall > 0 && !input.allowPartial) {
      // Roll the whole attempt back: nothing is dispensed unless the pharmacist agreed to a partial fill.
      throw conflict(`Only ${dispensed} of ${input.quantity} are in stock. Confirm a partial fill to dispense ${dispensed}.`);
    }

    const batchIds = result.allocations.map((a) => a.batchId);
    const batches = await tx.pharmacyStockBatch.findMany({ where: { id: { in: batchIds } }, select: { id: true, batchNumber: true } });
    const allocations = result.allocations.map((a) => ({ batchId: a.batchId, batchNumber: batches.find((b) => b.id === a.batchId)?.batchNumber ?? null, quantity: a.take }));

    await tx.prescriptionDispense.create({
      data: { fulfilmentId: id, itemId: item.id, facilityId, medicationName, quantity: dispensed, allocations, controlled, secondApproverId: controlled ? input.secondApproverId : null, dispensedById: actorId },
    });
    if (controlled) {
      await tx.controlledSubstanceEvent.create({
        data: { facilityId, medicationName, eventType: "DISPENSED", quantity: dispensed, patientId: f.patientId, staffId: actorId, reference: `fulfilment:${f.id}`, notes: `Second approver ${input.secondApproverId}` },
      });
    }
    await tx.prescription_fulfilmentsItem.update({
      where: { id: item.id },
      data: {
        quantityDispensed: { increment: dispensed },
        ...(input.substitution ? { substitutedWith: input.substitution.substituteName.trim(), substitutionReason: input.substitution.reason.trim(), substitutionApprovedBy: actorId } : {}),
      },
    });
    const lines = await tx.prescription_fulfilmentsItem.findMany({ where: { fulfilmentId: id }, select: { quantityPrescribed: true, quantityDispensed: true } });
    const status: FulfilmentStatus = statusAfterDispense(lines);
    const updated = await tx.prescription_fulfilments.update({ where: { id }, data: { status }, include: { items: true } });
    return { fulfilment: updated, dispensed, shortfall: result.shortfall, allocations };
  });
}

export interface CounselInput { notes: string; patientAcknowledged: boolean }

/** Records counselling and, when the patient acknowledges, completes the handover. */
export async function recordCounselling(facilityId: string, actorId: string, id: string, input: CounselInput) {
  return prisma.$transaction(async (tx) => {
    const f = await lockFulfilment(tx, facilityId, id);
    assertCanCounsel(f.status);
    const now = new Date();
    const acknowledgedAt = input.patientAcknowledged ? (f.patientAcknowledgedAt ?? now) : f.patientAcknowledgedAt;
    const complete = f.status === "DISPENSED" && !!acknowledgedAt;
    return tx.prescription_fulfilments.update({
      where: { id },
      data: {
        counselledById: actorId, counselledAt: now, counsellingNotes: input.notes.trim(), patientAcknowledgedAt: acknowledgedAt,
        completedAt: complete ? now : null,
      },
      include: { items: true },
    });
  });
}

export async function queueForPharmacy(facilityId: string, status?: FulfilmentStatus) {
  return prisma.prescription_fulfilments.findMany({
    where: { facilityId, ...(status ? { status } : { status: { in: ["REQUESTED", "VERIFIED", "PARTIALLY_DISPENSED"] } }) },
    orderBy: { requestedAt: "asc" },
    take: 200,
    select: {
      id: true, status: true, requestedAt: true, completedAt: true, counselledAt: true,
      patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true } },
      items: { select: { drugName: true, quantityPrescribed: true, quantityDispensed: true } },
    },
  });
}

export async function fulfilmentDetail(facilityId: string, id: string) {
  const f = await prisma.prescription_fulfilments.findFirst({
    where: { id, facilityId },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      dispenses: { orderBy: { dispensedAt: "asc" } },
      patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true, dateOfBirth: true, gender: true } },
      // Only this prescription is ever visible to the pharmacy, through this request.
      prescription: { select: { issuedAt: true, validUntil: true, notes: true, doctor: { select: { user: { select: { name: true } } } }, items: { orderBy: { sortOrder: "asc" } } } },
    },
  });
  if (!f) throw notFound("Request not found");
  return f;
}


/** Everything a pharmacist needs on one screen: the request, its safety alerts, and colleagues who may approve a controlled medicine. */
export async function fulfilmentView(facilityId: string, id: string, viewerUserId: string) {
  const request = await fulfilmentDetail(facilityId, id);
  const [{ alerts }, staff] = await Promise.all([
    safetyAlertsFor(prisma, facilityId, request.patientId, request.prescriptionId, request.items.map((i) => i.drugName)),
    prisma.facilityStaff.findMany({
      where: { facilityId, status: "ACTIVE", userId: { not: null } },
      select: { userId: true, facilityRole: true, accessLevel: true, permissionOverrides: true, user: { select: { name: true } } },
    }),
  ]);
  const approvers = staff
    .filter((m) => m.userId !== viewerUserId && effectivePermissions(m).includes("REVIEW_MEDICATIONS"))
    .map((m) => ({ userId: m.userId as string, name: m.user?.name ?? "Pharmacist" }));
  return { request, alerts, approvers };
}
