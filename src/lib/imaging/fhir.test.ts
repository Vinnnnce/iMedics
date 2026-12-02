import { describe, expect, it } from "vitest";
import { toFhirImagingStudy } from "./fhir";

const study = { id: "s1", studyInstanceUid: "1.2.3", accessionNumber: "ACC9", modality: "CT", description: "Chest", studyDate: new Date("2026-11-30T00:00:00Z"), patientId: "p1", patientMatch: "VERIFIED", series: [{ seriesInstanceUid: "1.2.3.4", modality: "CT", description: null, seriesNumber: 1, instances: [{ sopInstanceUid: "1.2.3.4.5", instanceNumber: 1 }, { sopInstanceUid: "1.2.3.4.6", instanceNumber: 2 }] }] };
describe("toFhirImagingStudy", () => {
  it("maps identifiers, counts and references without pixel data", () => {
    const r = toFhirImagingStudy(study);
    expect(r).toMatchObject({ resourceType: "ImagingStudy", status: "available", subject: { reference: "Patient/p1" }, numberOfSeries: 1, numberOfInstances: 2 });
    expect(r.identifier[0].value).toBe("urn:oid:1.2.3");
    expect(r.series[0].instance).toHaveLength(2);
    expect(JSON.stringify(r)).not.toMatch(/storageKey|sha256/);
  });
  it("does not present an unverified identity as an available study", () => expect(toFhirImagingStudy({ ...study, patientMatch: "NEEDS_REVIEW" }).status).toBe("registered"));
});
