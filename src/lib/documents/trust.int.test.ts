import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/** Patient-document verification rules, enforced by the database. Skipped unless HIS_TEST_DATABASE_URL is set. */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("patient document verification", () => {
  let prisma: PrismaClient;
  let seed: typeof import("../test-support/seed").seed;
  let patient: string; let patientUser: string; let doctorUser: string;
  const doc = (over: Record<string, unknown>) => seed(prisma, "PatientDocument", { anchors: { Patient: patient } }, {
    patientId: patient, category: "LAB_REPORT", title: `Report ${randomUUID().slice(0, 6)}`, uploadedById: patientUser, deletedAt: null, issuingFacilityId: null, ...over,
  });

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    seed = (await import("../test-support/seed")).seed;
    patientUser = (await seed(prisma, "User", {}, { email: `p-${randomUUID().slice(0, 8)}@example.test`, role: "PATIENT" })).id as string;
    doctorUser = (await seed(prisma, "User", {}, { email: `d-${randomUUID().slice(0, 8)}@example.test`, role: "DOCTOR" })).id as string;
    patient = (await seed(prisma, "Patient", {}, { userId: patientUser })).id as string;
  }, 120_000);
  afterAll(async () => { await prisma?.$disconnect(); });

  it("a patient's upload starts patient-supplied and unverified", async () => {
    const d = await doc({});
    expect(d).toMatchObject({ source: "PATIENT_SUPPLIED", verifiedAt: null, verifiedById: null });
  });

  it("a file from a clinician or facility cannot exist unverified", async () => {
    await expect(doc({ source: "CLINICIAN_ADDED", verifiedAt: null, verifiedById: null })).rejects.toThrow();
    await expect(doc({ source: "FACILITY_ISSUED", verifiedAt: new Date(), verifiedById: null })).rejects.toThrow();
    const ok = await doc({ source: "CLINICIAN_ADDED", verifiedAt: new Date(), verifiedById: doctorUser });
    expect(ok.verifiedById).toBe(doctorUser);
  });

  it("verification is attributed, and then cannot be changed, removed or re-labelled", async () => {
    const d = await doc({});
    const v = await prisma.patientDocument.update({ where: { id: d.id as string }, data: { verifiedById: doctorUser, verifiedAt: new Date() } });
    expect(v.verifiedById).toBe(doctorUser);
    await expect(prisma.patientDocument.update({ where: { id: d.id as string }, data: { verifiedAt: null, verifiedById: null } })).rejects.toThrow();
    await expect(prisma.patientDocument.update({ where: { id: d.id as string }, data: { verifiedById: patientUser } })).rejects.toThrow();
    await expect(prisma.patientDocument.update({ where: { id: d.id as string }, data: { source: "CLINICIAN_ADDED" } })).rejects.toThrow();
  });

  it("two clinicians verifying at once: exactly one verification is recorded", async () => {
    const d = await doc({});
    const attempt = (by: string) => prisma.patientDocument.updateMany({ where: { id: d.id as string, verifiedAt: null }, data: { verifiedById: by, verifiedAt: new Date() } });
    const results = await Promise.all([attempt(doctorUser), attempt(patientUser)]);
    expect(results.map((r) => r.count).sort()).toEqual([0, 1]);
  });
});
