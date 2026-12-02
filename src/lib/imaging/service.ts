import { createHash } from "node:crypto";
import type { DicomInfo } from "./dicom";

/** Compare DICOM demographics with the chart. VERIFIED only when every identifier present agrees; otherwise a human must review. */
export function matchPatient(
  dicom: Pick<DicomInfo, "patientName" | "patientBirthDate" | "patientSex">,
  patient: { firstName: string; lastName: string; dateOfBirth: Date | null; gender?: string | null },
): { result: "VERIFIED" | "NEEDS_REVIEW"; reasons: string[] } {
  const reasons: string[] = [];
  const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
  if (dicom.patientName) {
    const [family = "", given = ""] = dicom.patientName.split("^");
    const sameFamily = norm(family) === norm(patient.lastName), sameGiven = !given || norm(given) === norm(patient.firstName) || norm(patient.firstName).startsWith(norm(given)) || norm(given).startsWith(norm(patient.firstName));
    if (!sameFamily || !sameGiven) reasons.push("Patient name on the image does not match the chart");
  } else reasons.push("Image has no patient name");
  if (dicom.patientBirthDate && patient.dateOfBirth) {
    const d = patient.dateOfBirth.toISOString().slice(0, 10).replace(/-/g, "");
    if (d !== dicom.patientBirthDate) reasons.push("Date of birth on the image does not match the chart");
  }
  if (dicom.patientSex && patient.gender) {
    const a = dicom.patientSex.toUpperCase()[0], b = patient.gender.toUpperCase()[0];
    if ((a === "M" || a === "F") && (b === "M" || b === "F") && a !== b) reasons.push("Sex on the image does not match the chart");
  }
  return { result: reasons.length ? "NEEDS_REVIEW" : "VERIFIED", reasons };
}

/** A facility may open a study it performed or ordered. Nothing else. */
export function canAccessStudy(study: { performingFacilityId: string; orderingFacilityId: string | null }, facilityId: string): boolean {
  return study.performingFacilityId === facilityId || study.orderingFacilityId === facilityId;
}

export type ShareProblem = "REVOKED" | "EXPIRED" | "VIEW_LIMIT" | null;
export function shareProblem(share: { revokedAt: Date | null; expiresAt: Date; maxViews: number | null; viewCount: number }, now: Date): ShareProblem {
  if (share.revokedAt) return "REVOKED";
  if (share.expiresAt <= now) return "EXPIRED";
  if (share.maxViews != null && share.viewCount >= share.maxViews) return "VIEW_LIMIT";
  return null;
}
export const MAX_SHARE_HOURS = 24 * 14;
export const hashShareToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Storage key for an original instance. Server-generated only; client input never becomes part of a key. */
export const instanceKey = (facilityId: string, studyUid: string, sopUid: string) => `imaging/${facilityId}/${createHash("sha256").update(studyUid).digest("hex").slice(0, 24)}/${createHash("sha256").update(sopUid).digest("hex").slice(0, 32)}`;
export const stagingKey = (facilityId: string, id: string) => `imaging-staging/${facilityId}/${id}`;
export const isStagingKeyFor = (key: string, facilityId: string) => new RegExp(`^imaging-staging/${facilityId}/[0-9a-f-]{36}$`).test(key);
