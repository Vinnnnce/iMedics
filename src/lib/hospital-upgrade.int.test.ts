/**
 * Real-PostgreSQL checks for the hospital intelligence upgrade: migration constraints and triggers, the owner-membership
 * backfill, concurrency-safe dispensing, and ICU alert evaluation. Needs a disposable *_test database:
 *   HOSPITAL_UPGRADE_TEST_DATABASE_URL=postgres://…/medic_test npx vitest run src/lib/hospital-upgrade.int.test.ts
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const url = process.env.HOSPITAL_UPGRADE_TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith("_test")) throw new Error("Upgrade integration tests require a disposable *_test database");

describe.skipIf(!url)("hospital intelligence upgrade (real database)", () => {
  async function setup() {
    process.env.DATABASE_URL = url;
    const { prisma } = await import("@/lib/prisma");
    const run = Math.random().toString(36).slice(2, 8);
    const user = await prisma.user.create({ data: { clerkId: `up_${run}`, email: `up-${run}@example.test`, name: "Owner", role: "LAB_SCIENTIST", accountType: "HOSPITAL", status: "ACTIVE", onboardingComplete: true } });
    const facility = await prisma.labStaffProfile.create({ data: { userId: user.id, laboratoryName: `UP ${run}`, kind: "HOSPITAL", verificationStatus: "VERIFIED", isPublished: false, departments: [] } });
    return { prisma, run, user, facility };
  }
  const rejects = async (p: Promise<unknown>, re: RegExp) => { await expect(p).rejects.toThrow(re); };

  it("backfills a missing OWNER membership from the migration SQL, idempotently, without touching existing rows", async () => {
    const { prisma, user, facility, run } = await setup();
    const sql = readFileSync("prisma/migrations/20261129120000_facility_membership_integrity/migration.sql", "utf8");
    const insert = sql.slice(sql.indexOf("INSERT INTO"), sql.indexOf("-- Report what could not be mapped"));
    expect(await prisma.facilityStaff.count({ where: { facilityId: facility.id } })).toBe(0);
    await prisma.$executeRawUnsafe(insert);
    await prisma.$executeRawUnsafe(insert); // re-running changes nothing
    const rows = await prisma.facilityStaff.findMany({ where: { facilityId: facility.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: user.id, facilityRole: "OWNER", status: "ACTIVE", accessLevel: "FULL", invitationState: "ACCEPTED" });
    // a suspended owner is not re-created or reactivated
    await prisma.facilityStaff.update({ where: { id: rows[0].id }, data: { status: "SUSPENDED" } });
    await prisma.$executeRawUnsafe(insert);
    expect(await prisma.facilityStaff.findMany({ where: { facilityId: facility.id } })).toMatchObject([{ status: "SUSPENDED" }]);
    void run;
  });

  it("explains an invited-but-not-accepted user and admits them after acceptance", async () => {
    const { prisma, facility, run } = await setup();
    const { requireFacilityAccess } = await import("@/lib/facility-auth");
    const nurse = await prisma.user.create({ data: { clerkId: `nu_${run}`, email: `nu-${run}@example.test`, name: "Nurse", role: "PATIENT", accountType: "PATIENT", status: "ACTIVE", onboardingComplete: true } });
    const invite = await prisma.facilityStaff.create({ data: { facilityId: facility.id, email: nurse.email, fullName: "Nurse", facilityRole: "NURSE", status: "INVITED", accessLevel: "LIMITED", invitationState: "PENDING_ACCEPTANCE", inviteExpiresAt: new Date(Date.now() + 86_400_000) } });
    await expect(requireFacilityAccess(nurse, null, new Request("http://x/api"))).rejects.toMatchObject({ code: "INVITATION_PENDING" });
    await prisma.facilityStaff.update({ where: { id: invite.id }, data: { userId: nurse.id, status: "ACTIVE", invitationState: "ACCEPTED", accessLevel: "STANDARD" } });
    await expect(requireFacilityAccess(nurse, null, new Request("http://x/api"))).resolves.toMatchObject({ facilityRole: "NURSE" });
  });

  it("keeps the stock ledger append-only and non-negative at the database level", async () => {
    const { prisma, user, facility } = await setup();
    const batch = await prisma.pharmacyStockBatch.create({ data: { facilityId: facility.id, medicationName: "Amox", batchNumber: "B1", quantity: 10, expiresAt: new Date(Date.now() + 90 * 86_400_000) } });
    const tx = await prisma.inventoryTransaction.create({ data: { facilityId: facility.id, batchId: batch.id, kind: "RECEIPT", quantityDelta: 10, balanceAfter: 10, actorId: user.id } });
    await rejects(prisma.inventoryTransaction.update({ where: { id: tx.id }, data: { reason: "edited" } }), /append-only/);
    await rejects(prisma.inventoryTransaction.delete({ where: { id: tx.id } }), /append-only/);
    await rejects(prisma.inventoryTransaction.create({ data: { facilityId: facility.id, batchId: batch.id, kind: "DISPENSE", quantityDelta: -20, balanceAfter: -10, actorId: user.id } }), /balance_nonneg|check/i);
    await rejects(prisma.pharmacyStockBatch.update({ where: { id: batch.id }, data: { quantity: -1 } }), /quantity_nonneg|check/i);
    // status-only movements carry no quantity change
    await expect(prisma.inventoryTransaction.create({ data: { facilityId: facility.id, batchId: batch.id, kind: "QUARANTINE", quantityDelta: 0, balanceAfter: 10, reason: "temperature", actorId: user.id } })).resolves.toBeTruthy();
  });

  it("never over-dispenses under concurrent requests (guarded FEFO)", async () => {
    const { prisma, user, facility } = await setup();
    const { dispenseFefo } = await import("@/lib/pharmacy/ledger");
    const soon = await prisma.pharmacyStockBatch.create({ data: { facilityId: facility.id, medicationName: "Para", batchNumber: "S", quantity: 5, expiresAt: new Date(Date.now() + 10 * 86_400_000) } });
    await prisma.pharmacyStockBatch.create({ data: { facilityId: facility.id, medicationName: "Para", batchNumber: "Q", quantity: 100, expiresAt: new Date(Date.now() + 5 * 86_400_000), quarantined: true } });
    const attempts = await Promise.all(Array.from({ length: 6 }, () => prisma.$transaction((t) => dispenseFefo(t, { facilityId: facility.id, medicationName: "Para", quantity: 2, actorId: user.id }))));
    const dispensed = attempts.reduce((s, r) => s + r.allocations.reduce((a, x) => a + x.take, 0), 0);
    expect(dispensed).toBeLessThanOrEqual(5);
    const after = await prisma.pharmacyStockBatch.findUniqueOrThrow({ where: { id: soon.id } });
    expect(after.quantity).toBe(5 - dispensed);
    expect(after.quantity).toBeGreaterThanOrEqual(0);
    const ledger = await prisma.inventoryTransaction.findMany({ where: { facilityId: facility.id, kind: "DISPENSE" } });
    expect(-ledger.reduce((s, l) => s + l.quantityDelta, 0)).toBe(dispensed); // ledger matches stock exactly
    expect(await prisma.pharmacyStockBatch.count({ where: { facilityId: facility.id, quarantined: true, quantity: 100 } })).toBe(1); // quarantined stock untouched
  });

  it("refuses overlapping nurse shifts and keeps bed history immutable", async () => {
    const { prisma, user, facility, run } = await setup();
    const staff = await prisma.facilityStaff.create({ data: { facilityId: facility.id, userId: user.id, email: `s-${run}@example.test`, fullName: "N", facilityRole: "NURSE", status: "ACTIVE", accessLevel: "STANDARD", invitationState: "ACCEPTED" } });
    const t = (h: number) => new Date(Date.UTC(2026, 11, 1, h));
    const base = { facilityId: facility.id, staffId: staff.id, kind: "DAY", createdById: user.id };
    await prisma.nurseShift.create({ data: { ...base, startsAt: t(7), endsAt: t(15) } });
    await rejects(prisma.nurseShift.create({ data: { ...base, startsAt: t(14), endsAt: t(22) } }), /no_overlap|conflicting/i);
    await expect(prisma.nurseShift.create({ data: { ...base, startsAt: t(15), endsAt: t(23) } })).resolves.toBeTruthy(); // back-to-back is fine
    await rejects(prisma.nurseShift.create({ data: { ...base, startsAt: t(9), endsAt: t(8) } }), /time_order|check/i);
    const ward = await prisma.ward.create({ data: { facilityId: facility.id, name: "W" } });
    const bed = await prisma.bed.create({ data: { facilityId: facility.id, wardId: ward.id, label: "1" } });
    const ev = await prisma.bedEvent.create({ data: { facilityId: facility.id, bedId: bed.id, action: "BLOCK", toStatus: "BLOCKED", actorId: user.id, reason: "x" } });
    await rejects(prisma.bedEvent.delete({ where: { id: ev.id } }), /append-only/);
  });

  it("enforces ICU structure and raises alerts only from approved, governed rules", async () => {
    const { prisma, user, facility, run } = await setup();
    const { evaluateAdmissionAlerts } = await import("@/lib/icu/evaluate");
    const other = await prisma.labStaffProfile.create({ data: { userId: (await prisma.user.create({ data: { clerkId: `o2_${run}`, email: `o2-${run}@example.test`, name: "O2", role: "LAB_SCIENTIST", accountType: "HOSPITAL", status: "ACTIVE", onboardingComplete: true } })).id, laboratoryName: `OTHER ${run}`, kind: "HOSPITAL", verificationStatus: "VERIFIED", isPublished: false, departments: [] } });
    const central = await prisma.icuUnit.create({ data: { facilityId: facility.id, name: "Central ICU" } });
    await expect(prisma.icuUnit.create({ data: { facilityId: facility.id, name: "Cardiac ICU", parentId: central.id } })).resolves.toBeTruthy();
    await rejects(prisma.icuUnit.create({ data: { facilityId: other.id, name: "Rogue", parentId: central.id } }), /same facility/);

    const patient = await prisma.patient.create({ data: { firstName: "P", lastName: "T", caseNumber: `C-${run}`, dateOfBirth: new Date("1980-01-01"), gender: "MALE" } });
    const hospitalAdmission = await prisma.admission.create({ data: { facilityId: facility.id, patientId: patient.id, status: "ACTIVE", admissionDate: new Date() } });
    const icu = await prisma.icuAdmission.create({ data: { facilityId: facility.id, unitId: central.id, admissionId: hospitalAdmission.id, admittedById: user.id } });
    await rejects(prisma.icuAdmission.create({ data: { facilityId: facility.id, unitId: central.id, admissionId: hospitalAdmission.id, admittedById: user.id } }), /Unique|unique/); // one active ICU stay

    const now = new Date();
    const mins = (m: number) => new Date(now.getTime() - m * 60_000);
    for (const m of [12, 6, 1]) await prisma.icuObservation.create({ data: { facilityId: facility.id, icuAdmissionId: icu.id, kind: "VITALS", recordedAt: mins(m), recordedById: user.id, values: { map: 55 } } });

    // Nothing is configured, so nothing fires, however abnormal the readings.
    expect(await evaluateAdmissionAlerts(facility.id, icu.id, now)).toHaveLength(0);
    // A DRAFT rule does nothing either.
    const rule = await prisma.icuAlertRule.create({ data: { facilityId: facility.id, name: "Sustained low MAP", kind: "THRESHOLD", parameter: "map", comparator: "LT", threshold: 65, windowMinutes: 15, severity: "CRITICAL", createdById: user.id, rationale: "Local sepsis pathway v3" } });
    expect(await evaluateAdmissionAlerts(facility.id, icu.id, now)).toHaveLength(0);
    await prisma.icuAlertRule.update({ where: { id: rule.id }, data: { status: "APPROVED", approvedById: user.id, approvedAt: now } });
    const first = await evaluateAdmissionAlerts(facility.id, icu.id, now);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ severity: "CRITICAL", ruleVersion: 1 });
    expect(JSON.stringify(first[0].inputs)).toContain("clinical judgement");
    // Re-evaluating does not create a duplicate while the first is still open.
    expect(await evaluateAdmissionAlerts(facility.id, icu.id, now)).toHaveLength(0);
    expect(await prisma.icuAlert.count({ where: { icuAdmissionId: icu.id } })).toBe(1);
  });
});
