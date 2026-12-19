import { describe, expect, it } from "vitest";
import {
  createPatientDataRequestSchema,
  facilityPatientDataRequestActionSchema,
} from "./patient-data-requests";

const facilityId = "e77a7ca2-6ce5-4e8d-a67f-9f2d10b8567f";
const clinicalDocumentId = "1b7b2c7d-51b0-4ec1-9c60-0e22e7dc93e1";

describe("patient data request validation", () => {
  it("allows corrections to identify a specific released document when applicable", () => {
    const base = { facilityId, type: "CORRECTION", details: "My date of birth is incorrect." };
    expect(createPatientDataRequestSchema.safeParse(base).success).toBe(true);
    expect(createPatientDataRequestSchema.safeParse({ ...base, clinicalDocumentId }).success).toBe(true);
  });

  it("allows record-access requests without a document reference", () => {
    expect(createPatientDataRequestSchema.safeParse({
      facilityId, type: "ACCESS", legalBasis: "CONSENT",
      consentVersion: "patient-data-request-v1",
      details: "Please provide a copy of my records.",
    }).success).toBe(true);
  });

  it("requires an outcome before a facility closes a request", () => {
    expect(facilityPatientDataRequestActionSchema.safeParse({ action: "FULFILL" }).success).toBe(false);
    expect(facilityPatientDataRequestActionSchema.safeParse({ action: "DENY", response: "The requested record is not held here." }).success).toBe(true);
    expect(facilityPatientDataRequestActionSchema.safeParse({ action: "START_REVIEW" }).success).toBe(true);
    expect(facilityPatientDataRequestActionSchema.safeParse({ action: "START_REVIEW", response: "Not yet resolved." }).success).toBe(false);
  });
});
