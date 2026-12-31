import { prisma } from "@/lib/prisma";
import { visibleToDoctor } from "@/lib/booking";
import { toFhirImagingStudy } from "@/lib/imaging/fhir";
import { legacyLabResultIdsForFhir, releasedInvestigationFhirResources } from "@/lib/investigations/records";
import * as map from "./mappers";
import type { FhirResource } from "./types";

/** The newest records per source. Keeps one request bounded. */
const TAKE = 200;

export const RESOURCE_TYPES = [
  "Patient", "Practitioner", "Appointment", "Encounter", "Condition", "AllergyIntolerance",
  "Observation", "DiagnosticReport", "MedicationRequest", "ServiceRequest", "Specimen",
  "ImagingStudy", "DocumentReference", "Provenance",
] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const isResourceType = (value: string): value is ResourceType => (RESOURCE_TYPES as readonly string[]).includes(value);

type Source = (patientId: string) => Promise<FhirResource[]>;

const patient: Source = async (id) => (await prisma.patient.findMany({ where: { id, deletedAt: null }, take: 1 })).map(map.toPatient);

/** Only doctors who have actually treated or been booked by this patient. */
const practitioners: Source = async (patientId) =>
  (await prisma.doctorProfile.findMany({
    where: { id: { in: await doctorIds(patientId) } },
    include: { user: { select: { name: true } } },
    take: TAKE,
  })).map(map.toPractitioner);

async function doctorIds(patientId: string): Promise<string[]> {
  const select = { doctorId: true } as const;
  const rows = await Promise.all([
    prisma.appointment.findMany({ where: { patientId }, select, distinct: ["doctorId"], take: TAKE }),
    prisma.prescription.findMany({ where: { patientId }, select, distinct: ["doctorId"], take: TAKE }),
    prisma.consultation.findMany({ where: { patientId, status: "FINALIZED" }, select, distinct: ["doctorId"], take: TAKE }),
  ]);
  return [...new Set(rows.flat().map((row) => row.doctorId))];
}

const appointments: Source = async (patientId) =>
  (await prisma.appointment.findMany({
    where: { AND: [{ patientId }, visibleToDoctor] },
    include: { doctor: { select: { userId: true } } },
    orderBy: { scheduledAt: "desc" },
    take: TAKE,
  })).map(map.toAppointment);

const consultations = async (patientId: string) =>
  prisma.consultation.findMany({
    where: { patientId, status: "FINALIZED" },
    include: { doctor: { select: { userId: true } }, icd: { include: { release: { select: { system: true } } } } },
    orderBy: { createdAt: "desc" },
    take: TAKE,
  });

/** A clinician's unfinished draft is not part of the record yet. */
const latestHistory = (patientId: string) =>
  prisma.medicalHistory.findFirst({
    where: { patientId, OR: [{ status: "COMPLETE" }, { source: "PATIENT_REPORTED" }] },
    orderBy: { createdAt: "desc" },
  });

const labs: Source = async (patientId) => {
  const ids = await legacyLabResultIdsForFhir(patientId);
  const results = await prisma.labResult.findMany({
    where: { patientId, status: "VERIFIED", id: { in: ids } },
    include: { values: true },
    orderBy: { testDate: "desc" },
    take: TAKE,
  });
  return results.flatMap(map.toLabResources);
};

/** Released investigations, filtered to what the patient is allowed to see. */
const investigations: Source = async (patientId) =>
  (await releasedInvestigationFhirResources(patientId, "PATIENT")) as FhirResource[];

/** Facility studies with a confirmed identity. */
const imaging: Source = async (patientId) =>
  (await prisma.diagnosticStudy.findMany({
    where: { patientId, status: "AVAILABLE", patientMatch: "VERIFIED" },
    include: { series: { include: { instances: { select: { sopInstanceUid: true, instanceNumber: true } } } } },
    orderBy: { createdAt: "desc" },
    take: TAKE,
  })).map(toFhirImagingStudy);

const medications: Source = async (patientId) =>
  (await prisma.prescription.findMany({
    where: { patientId },
    include: { items: true, doctor: { select: { userId: true } } },
    orderBy: { issuedAt: "desc" },
    take: TAKE,
  })).flatMap(map.toMedicationRequests);

const SOURCES: Record<ResourceType, Source[]> = {
  Patient: [patient],
  Practitioner: [practitioners],
  Appointment: [appointments],
  Encounter: [async (id) => (await consultations(id)).map(map.toEncounter)],
  Condition: [
    async (id) => (await consultations(id)).flatMap((c) => map.toDiagnosisCondition(c) ?? []),
    async (id) => { const h = await latestHistory(id); return h ? map.toHistoryConditions(h) : []; },
  ],
  AllergyIntolerance: [async (id) => { const h = await latestHistory(id); return h ? map.toAllergies(h) : []; }],
  Observation: [labs, investigations],
  DiagnosticReport: [labs, investigations],
  MedicationRequest: [medications],
  ServiceRequest: [investigations],
  Specimen: [investigations],
  ImagingStudy: [imaging, investigations],
  DocumentReference: [investigations],
  Provenance: [investigations],
};

/** Every resource of the given types in one patient's record. Shared sources are queried once. */
export async function loadResources(patientId: string, types: readonly ResourceType[]): Promise<FhirResource[]> {
  const sources = [...new Set(types.flatMap((type) => SOURCES[type]))];
  const loaded = (await Promise.all(sources.map((source) => source(patientId)))).flat();
  const wanted = new Set<string>(types);
  return loaded.filter((resource) => wanted.has(resource.resourceType));
}
