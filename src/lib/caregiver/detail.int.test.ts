import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Representatives viewing a lab result, consultation or prescription (blueprint FR-013): only the fields the
 * patient themselves is shown, only released records, only in shared sections. Skipped unless HIS_TEST_DATABASE_URL is set.
 */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("representative record detail", () => {
  let prisma: PrismaClient;
  let svc: typeof import("./service");
  let seed: typeof import("../test-support/seed").seed;
  let patient: { id: string; userId: string };
  let patientUser: { id: string; email: string; role: "PATIENT" };
  let carer: { id: string; email: string; role: "PATIENT" };
  let labId: string; let pendingLabId: string; let consultId: string; let draftConsultId: string; let rxId: string;
  const carerEmail = `carer-${randomUUID().slice(0, 8)}@example.test`;
  const mkUser = async (email = `u-${randomUUID().slice(0, 8)}@example.test`) => ({ id: (await seed(prisma, "User", {}, { email, role: "PATIENT" })).id as string, email, role: "PATIENT" as const });
  async function grant(scopes: string[]) {
    const g = await svc.inviteCaregiver(patient, patientUser, { email: carerEmail, relationship: "Son", scopes, days: 30 });
    await svc.answerInvitation(carer, g.id, "ACCEPT");
    return g;
  }
  const end = (id: string) => svc.revokeGrant(patient, patientUser.id, id, undefined);

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    svc = await import("./service");
    seed = (await import("../test-support/seed")).seed;
    patientUser = await mkUser(); carer = await mkUser(carerEmail);
    patient = { id: (await seed(prisma, "Patient", {}, { userId: patientUser.id })).id as string, userId: patientUser.id };
    const anchors = { anchors: { Patient: patient.id } };
    const lab = await seed(prisma, "LabResult", anchors, { patientId: patient.id, panelType: "Full blood count", status: "VERIFIED", labName: "City Lab", testDate: new Date() });
    labId = lab.id as string;
    await seed(prisma, "LabResultValue", { anchors: { LabResult: labId } }, { resultId: labId, code: "HB", name: "Haemoglobin", value: "9.1", numericValue: 9.1, unit: "g/dL", refLow: 12, refHigh: 16, flag: "LOW" });
    pendingLabId = (await seed(prisma, "LabResult", anchors, { patientId: patient.id, panelType: "UNVERIFIED panel", status: "PENDING" })).id as string;
    consultId = (await seed(prisma, "Consultation", anchors, {
      patientId: patient.id, status: "FINALIZED", chiefComplaint: "Chest pain review", diagnosis: "Stable angina", treatmentPlan: "Start aspirin", recommendations: "Rest and review in 2 weeks",
      historyPresentIllness: "SECRET-HISTORY", differentialDiagnosis: "SECRET-DIFFERENTIAL", notes: "SECRET-INTERNAL-NOTE", examination: "SECRET-EXAM", finalizedAt: new Date(),
    })).id as string;
    draftConsultId = (await seed(prisma, "Consultation", anchors, { patientId: patient.id, status: "DRAFT", chiefComplaint: "UNFINISHED note" })).id as string;
    rxId = (await seed(prisma, "Prescription", anchors, { patientId: patient.id, status: "ACTIVE", notes: "Take with food" })).id as string;
    await seed(prisma, "PrescriptionItem", { anchors: { Prescription: rxId } }, { prescriptionId: rxId, drugName: "Aspirin", strength: "75mg", dose: "1 tablet", frequency: "Once daily", duration: "30 days", clinicalOverrideNotes: "SECRET-OVERRIDE", indication: "SECRET-INDICATION", sortOrder: 0 });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); });

  it("shows a lab result's values and nothing else", async () => {
    const g = await grant(["laboratory"]);
    const d = await svc.caregiverRecordDetail(carer, patient.id, "lab", labId);
    expect(d).toMatchObject({ kind: "lab", title: "Full blood count", source: "City Lab" });
    expect((d.values as { name: string; flag: string }[])[0]).toMatchObject({ name: "Haemoglobin", flag: "LOW" });
    await expect(svc.caregiverRecordDetail(carer, patient.id, "lab", pendingLabId)).rejects.toMatchObject({ status: 404 }); // unverified
    await end(g.id);
  });

  it("shows only the consultation fields the patient sees, never clinical notes", async () => {
    const g = await grant(["assessments"]);
    const d = await svc.caregiverRecordDetail(carer, patient.id, "consultation", consultId);
    expect(d).toMatchObject({ diagnosis: "Stable angina", plan: "Start aspirin", advice: "Rest and review in 2 weeks" });
    expect(JSON.stringify(d)).not.toMatch(/SECRET/);
    await expect(svc.caregiverRecordDetail(carer, patient.id, "consultation", draftConsultId)).rejects.toMatchObject({ status: 404 }); // unfinished
    await end(g.id);
  });

  it("shows a prescription's medicines without internal prescriber remarks", async () => {
    const g = await grant(["prescriptions"]);
    const d = await svc.caregiverRecordDetail(carer, patient.id, "prescription", rxId);
    const items = d.items as { drugName: string; strength: string }[];
    expect(items[0]).toMatchObject({ drugName: "Aspirin", strength: "75mg" });
    expect(JSON.stringify(d)).not.toMatch(/SECRET/);
    expect(d.notes).toBe("Take with food");
    await end(g.id);
  });

  it("refuses anything outside the shared sections, even for released records", async () => {
    const g = await grant(["laboratory"]); // not assessments, not prescriptions
    await expect(svc.caregiverRecordDetail(carer, patient.id, "consultation", consultId)).rejects.toMatchObject({ status: 404 });
    await expect(svc.caregiverRecordDetail(carer, patient.id, "prescription", rxId)).rejects.toMatchObject({ status: 404 });
    await end(g.id);
  });

  it("will not read a record under the wrong type or for the wrong patient", async () => {
    const g = await grant(["laboratory", "assessments", "prescriptions"]);
    await expect(svc.caregiverRecordDetail(carer, patient.id, "lab", consultId)).rejects.toMatchObject({ status: 404 });
    const other = await seed(prisma, "Patient");
    await expect(svc.caregiverRecordDetail(carer, other.id as string, "lab", labId)).rejects.toMatchObject({ status: 404 });
    await end(g.id);
  });

  it("is recorded in the grant history and audit log, and stops at revocation", async () => {
    const g = await grant(["laboratory"]);
    const before = await prisma.auditLog.count({ where: { userId: carer.id, action: "CAREGIVER_RECORD_VIEWED", resourceId: labId } });
    await svc.caregiverRecordDetail(carer, patient.id, "lab", labId);
    expect(await prisma.caregiverGrantEvent.count({ where: { grantId: g.id, eventType: "VIEWED" } })).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { userId: carer.id, action: "CAREGIVER_RECORD_VIEWED", resourceId: labId } })).toBe(before + 1);
    await end(g.id);
    await expect(svc.caregiverRecordDetail(carer, patient.id, "lab", labId)).rejects.toMatchObject({ status: 404 });
  });

  it("marks lab results, consultations and prescriptions as viewable detail, not files", () => {
    for (const kind of ["lab", "consultation", "prescription"]) expect(svc.openableKind(kind)).toBe("detail");
    expect(svc.openableKind("document")).toBe("pdf");
    expect(svc.openableKind("media")).toBe("file");
    expect(svc.openableKind("referral")).toBeNull();
  });
});
