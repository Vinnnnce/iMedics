/** FHIR R4 ImagingStudy for a stored study. Identifiers and counts only: no pixel data and no patient demographics beyond the reference. */
export interface StudyForFhir {
  id: string; studyInstanceUid: string; accessionNumber: string | null; modality: string; description: string | null; studyDate: Date | null; patientId: string; patientMatch: string;
  series: { seriesInstanceUid: string; modality: string; description: string | null; seriesNumber: number | null; instances: { sopInstanceUid: string; instanceNumber: number | null }[] }[];
}
export function toFhirImagingStudy(s: StudyForFhir) {
  return {
    resourceType: "ImagingStudy",
    id: s.id,
    identifier: [{ system: "urn:dicom:uid", value: `urn:oid:${s.studyInstanceUid}` }, ...(s.accessionNumber ? [{ type: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "ACSN" }] }, value: s.accessionNumber }] : [])],
    // A study whose identity is unconfirmed is reported as such instead of being presented as verified clinical data.
    status: s.patientMatch === "VERIFIED" ? "available" : "registered",
    subject: { reference: `Patient/${s.patientId}` },
    ...(s.studyDate ? { started: s.studyDate.toISOString() } : {}),
    modality: [...new Set(s.series.map((x) => x.modality))].map((code) => ({ system: "http://dicom.nema.org/resources/ontology/DCM", code })),
    ...(s.description ? { description: s.description } : {}),
    numberOfSeries: s.series.length,
    numberOfInstances: s.series.reduce((n, x) => n + x.instances.length, 0),
    series: s.series.map((x) => ({
      uid: x.seriesInstanceUid, ...(x.seriesNumber != null ? { number: x.seriesNumber } : {}), modality: { system: "http://dicom.nema.org/resources/ontology/DCM", code: x.modality },
      ...(x.description ? { description: x.description } : {}), numberOfInstances: x.instances.length,
      instance: x.instances.map((i) => ({ uid: i.sopInstanceUid, ...(i.instanceNumber != null ? { number: i.instanceNumber } : {}), sopClass: { system: "urn:ietf:rfc:3986", code: "urn:oid:1.2.840.10008.5.1.4.1.1.7" } })),
    })),
  };
}
