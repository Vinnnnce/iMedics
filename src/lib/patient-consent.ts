import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { badRequest, forbidden, notFound } from "@/lib/errors";

export const patientConsentActionSchema = z.enum([
  "TREATMENT",
  "SURGICAL_PROCEDURE",
  "DIAGNOSTIC_PROCEDURE",
  "DATA_DISCLOSURE",
  "RECORD_RELEASE",
  "MEDIA_RELEASE",
  "RESEARCH",
  "EMERGENCY_CARE",
  "REPRESENTATIVE_AUTHORIZATION",
]);

export const patientConsentLegalBasisSchema = z.enum([
  "PATIENT_AUTHORIZATION",
  "CONSENT",
  "CONTRACT",
  "LEGAL_OBLIGATION",
  "PUBLIC_TASK",
  "VITAL_INTEREST",
  "LEGITIMATE_INTEREST",
  "EMERGENCY_CARE",
]);

export const capturePatientConsentSchema = z.object({
  facilityId: z.string().uuid(),
  action: patientConsentActionSchema,
  legalBasis: patientConsentLegalBasisSchema,
  resourceType: z.string().trim().min(2).max(80),
  resourceId: z.string().uuid().optional(),
  scope: z.record(z.string(), z.unknown()).default({}),
  version: z.string().trim().min(1).max(100).default("patient-consent-v1"),
  expiresAt: z.coerce.date().optional(),
});

export async function assertActiveConsent(input: {
  patientId: string;
  facilityId: string;
  action: z.infer<typeof patientConsentActionSchema>;
  resourceType: string;
  resourceId?: string | null;
  allowEmergencyException?: boolean;
}): Promise<void> {
  if (!input.patientId || !input.facilityId) throw notFound("Patient or facility not found");
  const now = new Date();
  const consent = await prisma.patientConsentRecord.findFirst({
    where: {
      patientId: input.patientId,
      facilityId: input.facilityId,
      action: input.action,
      status: "GRANTED",
      capturedAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      withdrawnAt: null,
      resourceType: input.resourceType,
      ...(input.resourceId
        ? { OR: [{ resourceId: input.resourceId }, { resourceId: null }] }
        : {}),
    },
    select: { id: true },
  });
  if (consent) return;

  if (input.allowEmergencyException) {
    const emergency = await prisma.patientConsentRecord.findFirst({
      where: {
        patientId: input.patientId,
        facilityId: input.facilityId,
        action: "EMERGENCY_CARE",
        status: "GRANTED",
        legalBasis: "EMERGENCY_CARE",
        capturedAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        withdrawnAt: null,
        resourceType: input.resourceType,
      },
      select: { id: true },
    });
    if (emergency) return;
  }
  throw forbidden("Consent or a recorded lawful emergency exception is required");
}

export function consentErrorForMissingText(field: "reason" | "consent", value?: string): void {
  if (!value?.trim()) {
    throw badRequest(field === "consent" ? "Consent evidence is required" : "A reason is required");
  }
}
