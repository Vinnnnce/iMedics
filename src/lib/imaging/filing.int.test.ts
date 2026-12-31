import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { DicomInfo } from "./dicom";
import { fileStudy } from "./filing";

const run = process.env.TEST_DATABASE_URL ? describe : describe.skip;

run("filing a study (database)", () => {
  const stamp = Date.now();
  afterAll(() => prisma.$disconnect());

  it("checks every image, then files once", async () => {
    const user = await prisma.user.create({ data: { clerkId: `pacs-${stamp}`, email: `pacs-${stamp}@test.local`, name: "Test Centre", role: "LAB_SCIENTIST", status: "ACTIVE" } });
    const facility = await prisma.labStaffProfile.create({ data: { userId: user.id, laboratoryName: "Test Centre" } });
    const patient = await prisma.patient.create({ data: { caseNumber: `P-${stamp}`, firstName: "Ada", lastName: "Obi", gender: "FEMALE", dateOfBirth: new Date("1990-01-02") } });
    const info = (sop: string, patientName = "Obi^Ada") => ({
      studyInstanceUid: `1.2.${stamp}`, seriesInstanceUid: `1.3.${stamp}`, sopInstanceUid: sop, patientName, patientBirthDate: "19900102", patientSex: "F",
      modality: "CT", studyDate: "20261231", instanceNumber: 1, frames: 1,
    }) as unknown as DicomInfo;
    const store = vi.fn(async () => ({ sha256: "a".repeat(64), sizeBytes: 10 }));
    const input = { facilityId: facility.id, actorId: user.id, patient, source: "PACS" as const, acknowledgeMismatch: false };

    await expect(fileStudy({ ...input, files: [{ info: info("1.4"), store }, { info: info("1.5", "Else^Some"), store }] })).rejects.toThrow("identity check");
    expect(store).not.toHaveBeenCalled();

    const filed = await fileStudy({ ...input, files: [{ info: info("1.4"), store }] });
    expect(filed).toMatchObject({ patientMatch: "VERIFIED", instances: 1 });
    await expect(fileStudy({ ...input, files: [{ info: info("1.4"), store }] })).rejects.toThrow("already filed");

    const many = Array.from({ length: 200 }, (_, i) => ({ info: { ...info(`2.${i}`), studyInstanceUid: `9.9.${stamp}` }, store }));
    expect((await fileStudy({ ...input, files: many })).instances).toBe(200);
    expect(await prisma.diagnosticInstance.count({ where: { series: { study: { studyInstanceUid: `9.9.${stamp}` } } } })).toBe(200);
  });
});
