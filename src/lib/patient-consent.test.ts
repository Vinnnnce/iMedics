import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    patientConsentRecord: {
      findFirst: vi.fn(),
    },
  },
}));

import {
  assertActiveConsent,
  capturePatientConsentSchema,
} from "./patient-consent";

describe("patient consent records", () => {
  beforeEach(() => vi.resetAllMocks());

  it("accepts valid consent capture and rejects malformed capture", () => {
    expect(capturePatientConsentSchema.safeParse({
      facilityId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      action: "MEDIA_RELEASE",
      legalBasis: "CONSENT",
      resourceType: "MedicalMedia",
      resourceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      version: "patient-consent-v1",
    }).success).toBe(true);
    expect(capturePatientConsentSchema.safeParse({
      facilityId: "bad",
      action: "UNKNOWN",
      legalBasis: "CONSENT",
      resourceType: "",
    }).success).toBe(false);
  });

  it("allows an active consent for the exact facility, action and resource", async () => {
    vi.mocked(prisma.patientConsentRecord.findFirst).mockResolvedValue({ id: "consent-a" } as never);
    await expect(assertActiveConsent({
      patientId: "patient-a",
      facilityId: "facility-a",
      action: "RECORD_RELEASE",
      resourceType: "ClinicalDocument",
      resourceId: "document-a",
    })).resolves.toBeUndefined();
  });

  it("refuses missing consent and accepts a documented emergency exception", async () => {
    vi.mocked(prisma.patientConsentRecord.findFirst).mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "emergency-a" } as never);
    await expect(assertActiveConsent({
      patientId: "patient-a",
      facilityId: "facility-a",
      action: "SURGICAL_PROCEDURE",
      resourceType: "Operation",
      resourceId: "operation-a",
      allowEmergencyException: true,
    })).resolves.toBeUndefined();
  });

  it("fails closed when no consent or emergency exception exists", async () => {
    vi.mocked(prisma.patientConsentRecord.findFirst).mockResolvedValue(null);
    await expect(assertActiveConsent({
      patientId: "patient-a",
      facilityId: "facility-a",
      action: "DATA_DISCLOSURE",
      resourceType: "Facility",
    })).rejects.toMatchObject({ status: 403 });
  });
});
