import type { Prisma } from "@prisma/client";
import { icdSystem, labCoding, quantity, SYSTEMS } from "../terminology";
import type { FhirResource } from "./types";

/** Pure record → FHIR R4 mappers. Ids derive from our ids so a resource can be read again later. */

export type PatientRecord = Prisma.PatientGetPayload<object>;
export type HistoryRecord = Prisma.MedicalHistoryGetPayload<object>;
export type DoctorRecord = Prisma.DoctorProfileGetPayload<{ include: { user: { select: { name: true } } } }>;
export type AppointmentRecord = Prisma.AppointmentGetPayload<{ include: { doctor: { select: { userId: true } } } }>;
export type ConsultationRecord = Prisma.ConsultationGetPayload<{
  include: { doctor: { select: { userId: true } }; icd: { include: { release: { select: { system: true } } } } };
}>;
export type LabRecord = Prisma.LabResultGetPayload<{ include: { values: true } }>;
export type PrescriptionRecord = Prisma.PrescriptionGetPayload<{ include: { items: true; doctor: { select: { userId: true } } } }>;

const ref = (type: string, id: string) => ({ reference: `${type}/${id}` });
const day = (value: Date) => value.toISOString().slice(0, 10);
const clinicalStatus = (system: string) => ({ coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code: "active" }] });
const verification = (system: string, confirmed: boolean) => ({
  coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code: confirmed ? "confirmed" : "unconfirmed" }],
});

export function toPatient(p: PatientRecord): FhirResource {
  const gender = p.gender.toLowerCase();
  return {
    resourceType: "Patient",
    id: p.id,
    identifier: [{ system: SYSTEMS.caseNumber, value: p.caseNumber }],
    name: [{ family: p.lastName, given: [p.firstName, p.middleName].filter(Boolean), text: [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ") }],
    gender: gender === "male" || gender === "female" || gender === "other" ? gender : "unknown",
    birthDate: day(p.dateOfBirth),
  };
}

/** Keyed by the doctor's user id, which is what investigation records reference. */
export function toPractitioner(d: DoctorRecord): FhirResource {
  return {
    resourceType: "Practitioner",
    id: d.userId,
    active: d.verificationStatus === "VERIFIED",
    name: [{ text: d.user.name }],
    ...(d.specialty ? { qualification: [{ code: { text: d.specialty } }] } : {}),
  };
}

const APPOINTMENT_STATUS = {
  BOOKED: "pending", CONFIRMED: "booked", IN_PROGRESS: "arrived",
  COMPLETED: "fulfilled", CANCELLED: "cancelled", NO_SHOW: "noshow",
} as const;

export function toAppointment(a: AppointmentRecord): FhirResource {
  return {
    resourceType: "Appointment",
    id: a.id,
    status: APPOINTMENT_STATUS[a.status],
    start: a.scheduledAt.toISOString(),
    end: new Date(a.scheduledAt.getTime() + a.durationMinutes * 60_000).toISOString(),
    minutesDuration: a.durationMinutes,
    participant: [
      { actor: ref("Patient", a.patientId), status: "accepted" },
      { actor: ref("Practitioner", a.doctor.userId), status: a.status === "BOOKED" ? "needs-action" : "accepted" },
    ],
  };
}

/** Only finalised consultations are passed in; drafts never leave the platform. */
export function toEncounter(c: ConsultationRecord): FhirResource {
  return {
    resourceType: "Encounter",
    id: c.id,
    status: "finished",
    class: { system: SYSTEMS.actCode, code: "VR", display: "virtual" },
    subject: ref("Patient", c.patientId),
    participant: [{ individual: ref("Practitioner", c.doctor.userId) }],
    period: { start: c.createdAt.toISOString() },
    ...(c.appointmentId ? { appointment: [ref("Appointment", c.appointmentId)] } : {}),
    ...(c.chiefComplaint ? { reasonCode: [{ text: c.chiefComplaint }] } : {}),
  };
}

export function toDiagnosisCondition(c: ConsultationRecord): FhirResource | null {
  const text = c.icd?.description ?? c.diagnosis;
  if (!text) return null;
  const system = icdSystem(c.icd?.release?.system);
  return {
    resourceType: "Condition",
    id: `dx-${c.id}`,
    clinicalStatus: clinicalStatus("condition-clinical"),
    verificationStatus: verification("condition-ver-status", true),
    category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-category", code: "encounter-diagnosis" }] }],
    code: { text, ...(c.icd && system ? { coding: [{ system, code: c.icd.code, display: c.icd.description }] } : {}) },
    subject: ref("Patient", c.patientId),
    encounter: ref("Encounter", c.id),
    recordedDate: c.createdAt.toISOString(),
  };
}

/** Display text from the loosely structured JSON lists on a medical history. */
function labels(value: unknown, keys: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item === "string") return item.trim() ? [item] : [];
    if (!item || typeof item !== "object") return [];
    const found = keys.map((key) => (item as Record<string, unknown>)[key]).find((v) => typeof v === "string" && v.trim());
    return typeof found === "string" ? [found] : [];
  });
}

export function toHistoryConditions(h: HistoryRecord): FhirResource[] {
  return labels(h.pastHistory, ["diagnosis", "condition", "name"]).map((text, index) => ({
    resourceType: "Condition",
    id: `hx-${h.id}-${index}`,
    clinicalStatus: clinicalStatus("condition-clinical"),
    verificationStatus: verification("condition-ver-status", h.verifiedAt !== null),
    category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-category", code: "problem-list-item" }] }],
    code: { text },
    subject: ref("Patient", h.patientId),
    recordedDate: h.createdAt.toISOString(),
  }));
}

export function toAllergies(h: HistoryRecord): FhirResource[] {
  return labels(h.allergies, ["allergen", "name"]).map((text, index) => ({
    resourceType: "AllergyIntolerance",
    id: `al-${h.id}-${index}`,
    clinicalStatus: clinicalStatus("allergyintolerance-clinical"),
    verificationStatus: verification("allergyintolerance-verification", h.verifiedAt !== null),
    code: { text },
    patient: ref("Patient", h.patientId),
    recordedDate: h.createdAt.toISOString(),
  }));
}

export function toLabResources(r: LabRecord): FhirResource[] {
  const category = [{ coding: [{ system: SYSTEMS.observationCategory, code: "laboratory" }] }];
  const observations: FhirResource[] = r.values.map((v) => ({
    resourceType: "Observation",
    id: v.id,
    status: "final",
    category,
    code: { text: v.name, ...(v.code ? { coding: [labCoding(v.code, v.name)] } : {}) },
    subject: ref("Patient", r.patientId),
    effectiveDateTime: r.testDate.toISOString(),
    ...(v.numericValue != null ? { valueQuantity: quantity(v.numericValue, v.unit) } : { valueString: v.value }),
    ...(v.refLow != null || v.refHigh != null
      ? { referenceRange: [{ ...(v.refLow != null ? { low: quantity(v.refLow, v.unit) } : {}), ...(v.refHigh != null ? { high: quantity(v.refHigh, v.unit) } : {}) }] }
      : {}),
  }));
  return [
    ...observations,
    {
      resourceType: "DiagnosticReport",
      id: r.id,
      status: "final",
      category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/v2-0074", code: "LAB" }] }],
      code: { text: r.panelType },
      subject: ref("Patient", r.patientId),
      effectiveDateTime: r.testDate.toISOString(),
      ...(r.verifiedAt ? { issued: r.verifiedAt.toISOString() } : {}),
      result: observations.map((o) => ref("Observation", o.id)),
      ...(r.interpretation ? { conclusion: r.interpretation } : {}),
    },
  ];
}

const PRESCRIPTION_STATUS = { ACTIVE: "active", DISCONTINUED: "stopped", EXPIRED: "completed" } as const;

export function toMedicationRequests(p: PrescriptionRecord): FhirResource[] {
  return p.items.map((item) => {
    const instruction = [item.dose, item.frequency, item.duration, item.instructions].filter(Boolean).join(" ");
    return {
      resourceType: "MedicationRequest",
      id: item.id,
      status: PRESCRIPTION_STATUS[p.status],
      intent: "order",
      medicationCodeableConcept: { text: item.drugName },
      subject: ref("Patient", p.patientId),
      requester: ref("Practitioner", p.doctor.userId),
      authoredOn: p.issuedAt.toISOString(),
      ...(instruction ? { dosageInstruction: [{ text: instruction }] } : {}),
    };
  });
}
