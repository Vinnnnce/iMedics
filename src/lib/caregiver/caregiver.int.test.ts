import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Authorised-representative access against real PostgreSQL (blueprint FR-013, decision D4): invitation,
 * verified acceptance, scoped viewing of RELEASED records only, expiry, revocation, and the database-level
 * guards behind them. Skipped unless HIS_TEST_DATABASE_URL points at a migrated, disposable database.
 */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("caregiver access", () => {
  let prisma: PrismaClient;
  let svc: typeof import("./service");
  let seed: typeof import("../test-support/seed").seed;
  let patient: { id: string; userId: string };
  let patientUser: { id: string; email: string; role: "PATIENT" };
  const carerEmail = `carer-${randomUUID().slice(0, 8)}@example.test`;
  let carer: { id: string; email: string; role: "PATIENT" };
  let stranger: { id: string; email: string; role: "PATIENT" };
  let other: { id: string };
  const mkUser = async (role: "PATIENT" | "DOCTOR" | "ADMIN", email = `u-${randomUUID().slice(0, 8)}@example.test`) => {
    const u = await seed(prisma, "User", {}, { email, role });
    return { id: u.id as string, email, role } as { id: string; email: string; role: "PATIENT" };
  };

  async function invite(scopes: string[] = ["laboratory"], email = carerEmail, days = 30) {
    return svc.inviteCaregiver(patient, patientUser, { email, relationship: "Daughter", scopes, days });
  }
  async function accepted(scopes: string[] = ["laboratory"]) {
    const g = await invite(scopes, carerEmail);
    await svc.answerInvitation(carer, g.id, "ACCEPT");
    return g;
  }
  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    svc = await import("./service");
    seed = (await import("../test-support/seed")).seed;
    patientUser = await mkUser("PATIENT");
    carer = await mkUser("PATIENT", carerEmail);
    stranger = await mkUser("PATIENT");
    const p = await seed(prisma, "Patient", {}, { userId: patientUser.id });
    patient = { id: p.id as string, userId: patientUser.id };
    other = await seed(prisma, "Patient");
    // Released and unreleased material for the same patient.
    await seed(prisma, "LabResult", { Patient: patient.id }, { patientId: patient.id, panelType: "Full blood count", status: "VERIFIED" });
    await seed(prisma, "LabResult", { Patient: patient.id }, { patientId: patient.id, panelType: "UNVERIFIED lab draft", status: "PENDING" });
    await seed(prisma, "Consultation", { Patient: patient.id }, { patientId: patient.id, chiefComplaint: "Chest pain review", status: "FINALIZED" });
    await seed(prisma, "Consultation", { Patient: patient.id }, { patientId: patient.id, chiefComplaint: "UNFINISHED consultation note", status: "DRAFT" });
    await seed(prisma, "Prescription", { Patient: patient.id }, { patientId: patient.id, status: "ACTIVE" });
  }, 120_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  it("invites into PENDING, records the event, and sees nothing until accepted", async () => {
    const g = await invite(["laboratory"]);
    expect(g.status).toBe("PENDING");
    expect(g.granteeEmail).toBe(carerEmail);
    expect((await prisma.caregiverGrantEvent.findMany({ where: { grantId: g.id } })).map((e) => e.eventType)).toEqual(["INVITED"]);
    await expect(svc.caregiverCaseFile(carer, patient.id)).rejects.toMatchObject({ status: 404 });
    await svc.revokeGrant(patient, patientUser.id, g.id, "test cleanup");
  });

  it("refuses bad invitations: self, duplicates, unknown or empty scopes, silly durations", async () => {
    await expect(invite(["laboratory"], patientUser.email)).rejects.toMatchObject({ status: 400 });
    await expect(invite([])).rejects.toMatchObject({ status: 400 });
    await expect(invite(["laboratory", "everything"])).rejects.toMatchObject({ status: 400 });
    await expect(invite(["laboratory"], carerEmail, 0)).rejects.toMatchObject({ status: 400 });
    await expect(invite(["laboratory"], carerEmail, 366)).rejects.toMatchObject({ status: 400 });
    const g = await invite();
    await expect(invite(["radiology"])).rejects.toMatchObject({ status: 409 });
    await svc.revokeGrant(patient, patientUser.id, g.id, undefined);
  });

  it("only the account holding the invited address can see and answer the invitation", async () => {
    const g = await invite();
    expect((await svc.pendingInvitationsFor(stranger)).map((i) => i.id)).not.toContain(g.id);
    expect((await svc.pendingInvitationsFor(carer)).map((i) => i.id)).toContain(g.id);
    await expect(svc.answerInvitation(stranger, g.id, "ACCEPT")).rejects.toMatchObject({ status: 404 });
    // A staff account that holds the invited address still cannot act as a relative.
    const staffEmail = `staff-${randomUUID().slice(0, 8)}@example.test`;
    const staff = await mkUser("DOCTOR", staffEmail);
    const g2 = await invite(["laboratory"], staffEmail);
    await expect(svc.answerInvitation({ ...staff, role: "DOCTOR" as never }, g2.id, "ACCEPT")).rejects.toMatchObject({ status: 403 });
    await svc.revokeGrant(patient, patientUser.id, g.id, undefined);
    await svc.revokeGrant(patient, patientUser.id, g2.id, undefined);
  });

  it("shows an accepted representative only the chosen sections, and only released records", async () => {
    const g = await accepted(["laboratory"]);
    expect((await svc.patientsICareFor(carer.id)).map((p) => p.patientId)).toContain(patient.id);
    const view = await svc.caregiverCaseFile(carer, patient.id);
    const titles = view.entries.map((e) => e.title);
    expect(titles).toContain("Full blood count");
    expect(titles).not.toContain("UNVERIFIED lab draft"); // unreleased never appears, even inside a granted section
    expect(titles).not.toContain("Chest pain review");   // a section the patient did not share
    expect(titles.some((t) => t.startsWith("Prescription"))).toBe(false);
    expect(view.entries.every((e) => e.section === "laboratory")).toBe(true);
    expect(view.sharedSections).toEqual(["laboratory"]);
    expect(JSON.stringify(view)).not.toMatch(/href|pdfHref/); // no links into patient-only screens
    // Each view is part of the consent history and the platform audit trail.
    expect(await prisma.caregiverGrantEvent.count({ where: { grantId: g.id, eventType: "VIEWED" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { userId: carer.id, patientId: patient.id, action: "CAREGIVER_CASE_FILE_VIEWED" } })).toBeGreaterThan(0);
    await svc.revokeGrant(patient, patientUser.id, g.id, undefined);
  });

  it("widening is a new, explicit grant: another section appears only after the patient grants it", async () => {
    const g = await accepted(["laboratory"]);
    expect((await svc.caregiverCaseFile(carer, patient.id)).entries.map((e) => e.title)).not.toContain("Chest pain review");
    await svc.revokeGrant(patient, patientUser.id, g.id, "widening");
    const g2 = await accepted(["laboratory", "assessments", "prescriptions"]);
    const wider = (await svc.caregiverCaseFile(carer, patient.id)).entries;
    expect(wider.map((e) => e.title)).toContain("Chest pain review");
    expect(wider.map((e) => e.title)).not.toContain("UNFINISHED consultation note");
    expect(wider.some((e) => e.section === "prescriptions")).toBe(true);
    await svc.revokeGrant(patient, patientUser.id, g2.id, undefined);
  });

  it("treats other patients, strangers and ended access as not found", async () => {
    const g = await accepted();
    await expect(svc.caregiverCaseFile(carer, other.id as string)).rejects.toMatchObject({ status: 404 });
    await expect(svc.caregiverCaseFile(stranger, patient.id)).rejects.toMatchObject({ status: 404 });
    await svc.revokeGrant(patient, patientUser.id, g.id, undefined);
  });

  it("ends access by itself at expiry, with no job needed", async () => {
    const g = await accepted();
    const future = new Date(Date.now() + 400 * 86_400_000);
    await expect(svc.caregiverCaseFile(carer, patient.id, undefined, future)).rejects.toMatchObject({ status: 404 });
    expect(await svc.patientsICareFor(carer.id, future)).toHaveLength(0);
    const listed = (await svc.listGrantsForPatient(patient.id, future)).find((x) => x.id === g.id);
    expect(listed?.effectiveStatus).toBe("EXPIRED");
    await svc.revokeGrant(patient, patientUser.id, g.id, undefined);
  });

  it("revocation takes effect on the very next request and cannot be undone", async () => {
    const g = await accepted();
    await svc.caregiverCaseFile(carer, patient.id);
    await svc.revokeGrant(patient, patientUser.id, g.id, "No longer needed");
    await expect(svc.caregiverCaseFile(carer, patient.id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.revokeGrant(patient, patientUser.id, g.id, undefined)).rejects.toMatchObject({ status: 409 });
    await expect(svc.answerInvitation(carer, g.id, "ACCEPT")).rejects.toMatchObject({ status: 409 });
    await expect(prisma.$executeRaw`UPDATE caregiver_grants SET status = 'ACTIVE', revoked_at = NULL WHERE id = ${g.id}::uuid`).rejects.toThrow();
  });

  it("lets only the owning patient revoke, and declining ends an invitation", async () => {
    const g = await invite();
    await expect(svc.revokeGrant({ id: other.id as string }, stranger.id, g.id, undefined)).rejects.toMatchObject({ status: 404 });
    const declined = await svc.answerInvitation(carer, g.id, "DECLINE");
    expect(declined.status).toBe("DECLINED");
    await expect(svc.caregiverCaseFile(carer, patient.id)).rejects.toMatchObject({ status: 404 });
  });

  it("keeps the consent history append-only and enforces grant rules in the database", async () => {
    const g = await accepted(["laboratory"]);
    const ev = await prisma.caregiverGrantEvent.findFirstOrThrow({ where: { grantId: g.id } });
    await expect(prisma.caregiverGrantEvent.update({ where: { id: ev.id }, data: { eventType: "REVOKED" } })).rejects.toThrow();
    await expect(prisma.caregiverGrantEvent.delete({ where: { id: ev.id } })).rejects.toThrow();
    // Scopes and address of a grant cannot be edited in place: widening must be a new grant.
    await expect(prisma.$executeRaw`UPDATE caregiver_grants SET scopes = ARRAY['laboratory','assessments'] WHERE id = ${g.id}::uuid`).rejects.toThrow();
    await expect(prisma.$executeRaw`UPDATE caregiver_grants SET grantee_email = 'x@example.test' WHERE id = ${g.id}::uuid`).rejects.toThrow();
    await expect(prisma.caregiverGrant.create({ data: { patientId: patient.id, granteeEmail: "empty@example.test", relationship: "x", scopes: [], expiresAt: new Date(Date.now() + 86_400_000), createdById: patientUser.id } })).rejects.toThrow();
    await svc.revokeGrant(patient, patientUser.id, g.id, undefined);
  });

  it("caps how many people can hold open access at once", async () => {
    const made: string[] = [];
    for (let i = 0; i < 10; i += 1) made.push((await invite(["laboratory"], `cap-${i}-${randomUUID().slice(0, 6)}@example.test`)).id);
    await expect(invite(["laboratory"], `cap-x-${randomUUID().slice(0, 6)}@example.test`)).rejects.toMatchObject({ status: 409 });
    for (const id of made) await svc.revokeGrant(patient, patientUser.id, id, undefined);
  });
});
