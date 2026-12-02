import { webhookUrlProblem } from "../partners";

/**
 * DICOMweb (QIDO-RS / WADO-RS / STOW-RS) helpers. The server talks to the PACS; browsers never receive its credentials.
 * Endpoints must be public https (SSRF guard shared with partner webhooks) and are authenticated by a bearer token read from
 * the environment variable named in `authSecretRef` (never stored in the database).
 */

export const urlProblem = webhookUrlProblem;

/** Build a QIDO-RS study query. Only whitelisted attributes are forwarded; values are encoded. */
export function qidoStudyQuery(base: string, q: { patientId?: string; accession?: string; modality?: string; studyDate?: string; limit?: number }): string {
  const url = new URL(`${base.replace(/\/+$/, "")}/studies`);
  if (q.patientId) url.searchParams.set("PatientID", q.patientId);
  if (q.accession) url.searchParams.set("AccessionNumber", q.accession);
  if (q.modality) url.searchParams.set("ModalitiesInStudy", q.modality);
  if (q.studyDate) url.searchParams.set("StudyDate", q.studyDate);
  url.searchParams.set("limit", String(Math.min(Math.max(q.limit ?? 50, 1), 200)));
  url.searchParams.set("includefield", "00081030");
  return url.toString();
}

type DicomJsonValue = { vr: string; Value?: unknown[] };
const first = (j: Record<string, DicomJsonValue>, tag: string): string | null => {
  const v = j[tag]?.Value?.[0];
  if (v == null) return null;
  if (typeof v === "object" && v !== null && "Alphabetic" in v) return String((v as { Alphabetic: string }).Alphabetic);
  return String(v);
};

export interface RemoteStudy { studyInstanceUid: string; patientId: string | null; patientName: string | null; accession: string | null; modality: string | null; studyDate: string | null; description: string | null }
/** Parse a QIDO-RS DICOM-JSON response into a safe, minimal list. Entries without a study UID are dropped. */
export function parseQidoStudies(json: unknown): RemoteStudy[] {
  if (!Array.isArray(json)) return [];
  const out: RemoteStudy[] = [];
  for (const item of json as Record<string, DicomJsonValue>[]) {
    const uid = first(item, "0020000D");
    if (!uid || !/^[0-9.]{1,64}$/.test(uid)) continue;
    out.push({ studyInstanceUid: uid, patientId: first(item, "00100020"), patientName: first(item, "00100010"), accession: first(item, "00080050"), modality: first(item, "00080061"), studyDate: first(item, "00080020"), description: first(item, "00081030") });
  }
  return out;
}

export function bearerFor(secretRef: string | null): Record<string, string> {
  if (!secretRef) return {};
  if (!/^[A-Z][A-Z0-9_]{2,60}$/.test(secretRef)) throw new Error("Invalid secret reference");
  const token = process.env[secretRef];
  return token ? { Authorization: `Bearer ${token}` } : {};
}
