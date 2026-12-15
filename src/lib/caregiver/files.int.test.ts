import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Representatives opening files (blueprint FR-013) against real PostgreSQL: a released document as PDF and a
 * released, clean image, both limited to the sections the patient shared, both ending at revocation or expiry.
 * Object storage is replaced by a stub; everything else is real. Skipped unless HIS_TEST_DATABASE_URL is set.
 */
vi.mock("@/lib/storage", () => ({
  DOWNLOAD_URL_TTL_SECONDS: 300,
  presignDownload: async (key: string) => `https://files.test/${key}?sig=stub`,
}));

const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("representative file access", () => {
  let prisma: PrismaClient;
  let svc: typeof import("./service");
  let files: typeof import("./files");
  let entriesMod: typeof import("../case-file/entries");
  let seed: typeof import("../test-support/seed").seed;
  let patient: { id: string; userId: string };
  let patientUser: { id: string; email: string; role: "PATIENT" };
  let carer: { id: string; email: string; role: "PATIENT" };
  let stranger: { id: string; email: string; role: "PATIENT" };
  let docId: string; let draftDocId: string; let mediaId: string; let dirtyMediaId: string;
  let docSection: string; let mediaSection: string;
  const carerEmail = `carer-${randomUUID().slice(0, 8)}@example.test`;
  const mkUser = async (email = `u-${randomUUID().slice(0, 8)}@example.test`) => {
    const u = await seed(prisma, "User", {}, { email, role: "PATIENT" });
    return { id: u.id as string, email, role: "PATIENT" as const };
  };
  async function grant(scopes: string[]) {
    const g = await svc.inviteCaregiver(patient, patientUser, { email: carerEmail, relationship: "Son", scopes, days: 30 });
    await svc.answerInvitation(carer, g.id, "ACCEPT");
    return g;
  }
  const end = (id: string) => svc.revokeGrant(patient, patientUser.id, id, undefined);

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    svc = await import("./service");
    files = await import("./files");
    entriesMod = await import("../case-file/entries");
    seed = (await import("../test-support/seed")).seed;

    patientUser = await mkUser(); carer = await mkUser(carerEmail); stranger = await mkUser();
    patient = { id: (await seed(prisma, "Patient", {}, { userId: patientUser.id })).id as string, userId: patientUser.id };
    const facility = await seed(prisma, "LabStaffProfile", {}, { kind: "HOSPITAL", organizationName: `QA Files ${randomUUID().slice(0, 6)}` });
    const author = await seed(prisma, "User", {}, { role: "DOCTOR" });
    const template = await seed(prisma, "ClinicalDocumentTemplate", { anchors: { LabStaffProfile: facility.id as string } }, { createdById: author.id });
    const version = await seed(prisma, "ClinicalDocumentTemplateVersion", {}, {
      templateId: template.id, version: 1, status: "PUBLISHED", editedById: author.id,
      definition: { sections: [{ id: "s", title: "Course", fields: [{ id: "c", label: "Hospital course", type: "textarea" }] }] },
    });
    const anchors = { anchors: { LabStaffProfile: facility.id as string, Patient: patient.id } };
    const docBase = { authorId: author.id, templateVersionId: version.id, patientId: patient.id, facilityId: facility.id, content: { c: "Recovered well." } };
    docId = (await seed(prisma, "ClinicalDocument", anchors, { ...docBase, title: "Discharge summary", status: "FINAL", releasedToPatientAt: new Date(), finalizedAt: new Date() })).id as string;
    draftDocId = (await seed(prisma, "ClinicalDocument", anchors, { ...docBase, title: "Unfinished draft", status: "DRAFT", releasedToPatientAt: null })).id as string;
    const mediaBase = { patientId: patient.id, facilityId: facility.id, reportStatus: "VERIFIED", releasedToPatientAt: new Date(), deletedAt: null };
    mediaId = (await seed(prisma, "MedicalMedia", anchors, { ...mediaBase, scanStatus: "CLEAN", storageKey: `medical-media/final/${facility.id}/${patient.id}/${randomUUID().slice(0, 8)}` })).id as string;
    dirtyMediaId = (await seed(prisma, "MedicalMedia", anchors, { ...mediaBase, scanStatus: "NOT_SCANNED", storageKey: `medical-media/final/${facility.id}/${patient.id}/${randomUUID().slice(0, 8)}` })).id as string;

    const entries = await entriesMod.loadReleasedEntries(patient.id);
    const section = (kind: string, id: string) => {
      const e = entries.find((x) => x.kind === kind && x.id === id);
      if (!e) throw new Error(`fixture ${kind} ${id} is not a released entry`);
      return e.folder as string;
    };
    docSection = section("document", docId);
    mediaSection = section("media", mediaId);
  }, 180_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  it("fixtures are what the test assumes: the draft is not released, the two files sit in different sections", async () => {
    const ids = (await entriesMod.loadReleasedEntries(patient.id)).filter((e) => e.kind === "document").map((e) => e.id);
    expect(ids).toContain(docId);
    expect(ids).not.toContain(draftDocId);
    expect(docSection).not.toBe(mediaSection);
  });

  it("opens a shared document as a PDF, and records who opened it in every trail", async () => {
    const g = await grant([docSection]);
    const { bytes, filename } = await files.caregiverDocumentPdf(carer, patient.id, docId);
    expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe("%PDF");
    expect(filename).toMatch(/\.pdf$/);
    expect(await prisma.clinicalDocumentEvent.count({ where: { documentId: docId, action: "REPRESENTATIVE_DOWNLOADED", actorId: carer.id } })).toBe(1);
    expect(await prisma.caregiverGrantEvent.count({ where: { grantId: g.id, eventType: "VIEWED" } })).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { userId: carer.id, action: "CAREGIVER_DOCUMENT_OPENED", resourceId: docId } })).toBe(1);
    await end(g.id);
  });

  it("will not open a file from a section the patient did not share", async () => {
    const g = await grant([mediaSection]); // shares the image's section, not the document's
    await expect(files.caregiverDocumentPdf(carer, patient.id, docId)).rejects.toMatchObject({ status: 404 });
    const link = await files.caregiverMediaLink(carer, patient.id, mediaId);
    expect(link.url).toContain("files.test");
    expect(link.expiresInSeconds).toBe(300);
    await end(g.id);
    const g2 = await grant([docSection]);
    await expect(files.caregiverMediaLink(carer, patient.id, mediaId)).rejects.toMatchObject({ status: 404 });
    await end(g2.id);
  });

  it("never opens an unreleased document or an unscanned file, even in a shared section", async () => {
    const g = await grant([docSection, mediaSection]);
    await expect(files.caregiverDocumentPdf(carer, patient.id, draftDocId)).rejects.toMatchObject({ status: 404 });
    // Listed as released, but not yet scanned clean: the download is still refused.
    await expect(files.caregiverMediaLink(carer, patient.id, dirtyMediaId)).rejects.toMatchObject({ status: 404 });
    await end(g.id);
  });

  it("treats a different patient, a stranger and a made-up id as not found", async () => {
    const g = await grant([docSection, mediaSection]);
    const other = await seed(prisma, "Patient");
    await expect(files.caregiverDocumentPdf(carer, other.id as string, docId)).rejects.toMatchObject({ status: 404 });
    await expect(files.caregiverDocumentPdf(stranger, patient.id, docId)).rejects.toMatchObject({ status: 404 });
    await expect(files.caregiverMediaLink(carer, patient.id, randomUUID())).rejects.toMatchObject({ status: 404 });
    await end(g.id);
  });

  it("stops the instant access is revoked or expires", async () => {
    const g = await grant([docSection, mediaSection]);
    await files.caregiverMediaLink(carer, patient.id, mediaId);
    const future = new Date(Date.now() + 400 * 86_400_000);
    await expect(svc.authorizeCaregiverItem(carer, patient.id, "document", docId, future)).rejects.toMatchObject({ status: 404 });
    await end(g.id);
    await expect(files.caregiverDocumentPdf(carer, patient.id, docId)).rejects.toMatchObject({ status: 404 });
    await expect(files.caregiverMediaLink(carer, patient.id, mediaId)).rejects.toMatchObject({ status: 404 });
  });

  it("marks which entries open and how, and offers nothing for the rest", async () => {
    const g = await grant([docSection, mediaSection]);
    const view = await svc.caregiverCaseFile(carer, patient.id);
    expect(view.entries.find((e) => e.id === docId)?.opens).toBe("pdf");
    expect(view.entries.find((e) => e.id === mediaId)?.opens).toBe("file");
    expect(svc.openableKind("lab")).toBe("detail");
    expect(svc.openableKind("prescription")).toBe("detail");
    expect(svc.openableKind("referral")).toBeNull();
    await end(g.id);
  });
});
