import { z } from "zod";

export const createPatientDataRequestSchema = z.object({
  facilityId: z.string().uuid(),
  type: z.enum(["ACCESS", "CORRECTION", "DISCLOSURE"]),
  legalBasis: z.enum([
    "PATIENT_AUTHORIZATION",
    "CONSENT",
    "CONTRACT",
    "LEGAL_OBLIGATION",
    "PUBLIC_TASK",
    "VITAL_INTEREST",
    "LEGITIMATE_INTEREST",
    "EMERGENCY_CARE",
  ]).default("PATIENT_AUTHORIZATION"),
  consentVersion: z.string().trim().max(100).optional(),
  clinicalDocumentId: z.string().uuid().optional(),
  details: z.string().trim().min(10).max(4000),
});

export const facilityPatientDataRequestActionSchema = z.object({
  action: z.enum(["START_REVIEW", "FULFILL", "DENY"]),
  response: z.string().trim().min(10).max(4000).optional(),
}).superRefine((body, context) => {
  if ((body.action === "FULFILL" || body.action === "DENY") && !body.response) {
    context.addIssue({ code: "custom", path: ["response"], message: "A response is required to close a request" });
  }
  if (body.action === "START_REVIEW" && body.response !== undefined) {
    context.addIssue({ code: "custom", path: ["response"], message: "A response can only be recorded when resolving a request" });
  }
});
