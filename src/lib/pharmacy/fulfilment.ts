import { badRequest, conflict, forbidden } from "@/lib/errors";

/**
 * Rules for filling a prescription at a pharmacy (blueprint §4 medication management, §8.3).
 * Pure functions: the service persists, the routes authenticate and authorise, these decide.
 */
export type FulfilmentStatus = "REQUESTED" | "VERIFIED" | "PARTIALLY_DISPENSED" | "DISPENSED" | "REJECTED" | "CANCELLED";

export const FULFILMENT_STATUS_LABEL: Record<FulfilmentStatus, string> = {
  REQUESTED: "Sent to the pharmacy",
  VERIFIED: "Checked by the pharmacist",
  PARTIALLY_DISPENSED: "Partly dispensed",
  DISPENSED: "Dispensed",
  REJECTED: "Could not be filled",
  CANCELLED: "Cancelled",
};

export interface FillablePrescription { status: string; validUntil: Date | null }

export function assertPrescriptionFillable(p: FillablePrescription, now: Date) {
  if (p.status !== "ACTIVE") throw conflict("Only an active prescription can be sent to a pharmacy");
  if (p.validUntil && p.validUntil <= now) throw conflict("This prescription has expired; ask your doctor for a new one");
}

export interface LineLike { quantityPrescribed: number; quantityDispensed: number }
export const remaining = (l: LineLike) => Math.max(0, l.quantityPrescribed - l.quantityDispensed);

/** Status after a dispense, derived from the lines so it can never disagree with the stock actually handed over. */
export function statusAfterDispense(lines: readonly LineLike[]): "VERIFIED" | "PARTIALLY_DISPENSED" | "DISPENSED" {
  const fillable = lines.filter((l) => l.quantityPrescribed > 0);
  const dispensedAny = lines.some((l) => l.quantityDispensed > 0);
  if (fillable.length > 0 && fillable.every((l) => l.quantityDispensed >= l.quantityPrescribed)) return "DISPENSED";
  return dispensedAny ? "PARTIALLY_DISPENSED" : "VERIFIED";
}

export function assertCanVerify(status: FulfilmentStatus) {
  if (status !== "REQUESTED") throw conflict("This request has already been checked, closed or withdrawn");
}

export function assertCanDispense(status: FulfilmentStatus, line: LineLike, quantity: number) {
  if (status !== "VERIFIED" && status !== "PARTIALLY_DISPENSED") {
    throw conflict(status === "REQUESTED" ? "The pharmacist must check this prescription before anything is dispensed" : "This request is closed");
  }
  if (line.quantityPrescribed <= 0) throw conflict("The prescriber did not state a quantity for this item; ask them to specify it");
  if (!Number.isInteger(quantity) || quantity <= 0) throw badRequest("Quantity must be a whole number above zero");
  if (quantity > remaining(line)) throw conflict(`Only ${remaining(line)} remain to be dispensed on this item`);
}

export function assertCanReject(status: FulfilmentStatus, anyDispensed: boolean) {
  if (status !== "REQUESTED" && status !== "VERIFIED") {
    throw conflict(anyDispensed || status === "PARTIALLY_DISPENSED" || status === "DISPENSED" ? "Something has already been dispensed" : "This request is already closed");
  }
}

export function assertCanCancel(status: FulfilmentStatus) {
  if (status !== "REQUESTED") throw conflict("Only a request the pharmacy has not started on can be withdrawn");
}

export interface SubstitutionInput { substituteName: string; reason: string }

/** A substitute must really differ from what was prescribed, be explained, and be approved by the pharmacist. */
export function validateSubstitution(prescribedName: string, input: SubstitutionInput) {
  const norm = (v: string) => v.trim().toLowerCase();
  if (!input.substituteName.trim()) throw badRequest("Name the substitute medicine");
  if (norm(input.substituteName) === norm(prescribedName)) throw badRequest("The substitute is the same medicine as prescribed");
  if (input.reason.trim().length < 5) throw badRequest("Give the reason for the substitution");
}

/** A controlled medicine needs a second, different, authorised person. */
export function assertControlledApproval(opts: { controlled: boolean; dispenserId: string; secondApproverId?: string | null; secondApproverAuthorised: boolean }) {
  if (!opts.controlled) return;
  if (!opts.secondApproverId) throw forbidden("A controlled medicine needs a second pharmacist to approve it");
  if (opts.secondApproverId === opts.dispenserId) throw forbidden("The second approver must be a different person");
  if (!opts.secondApproverAuthorised) throw forbidden("The second approver is not authorised to dispense at this pharmacy");
}

/**
 * Alerts raised at verification must be acknowledged by the pharmacist before anything can be dispensed.
 * Critical interactions and allergy matches are never silently overridden.
 */
export function assertAlertsAcknowledged(alerts: readonly unknown[], acknowledged: boolean, note?: string) {
  if (alerts.length === 0) return;
  if (!acknowledged) throw conflict("Safety alerts were found. Review them and confirm before continuing");
  if (!note || note.trim().length < 5) throw badRequest("Record why it is safe to proceed despite the alerts");
}

export function isHandedOver(f: { status: FulfilmentStatus; counselledAt: Date | null; patientAcknowledgedAt: Date | null }) {
  return f.status === "DISPENSED" && !!f.counselledAt && !!f.patientAcknowledgedAt;
}

export function assertCanCounsel(status: FulfilmentStatus) {
  if (status !== "PARTIALLY_DISPENSED" && status !== "DISPENSED") throw conflict("Counselling is recorded when medicines are handed over");
}

export type DisplayAlert =
  | { kind: "ALLERGY"; allergen: string }
  | { kind: "INTERACTION"; severity: string; between: [string, string]; description: string };

/** Plain-language text for a safety alert, so a pharmacist reads the same words everywhere. */
export function describeAlert(alert: DisplayAlert): string {
  return alert.kind === "ALLERGY"
    ? `Recorded allergy to ${alert.allergen}`
    : `${alert.severity} interaction between ${alert.between[0]} and ${alert.between[1]}: ${alert.description}`;
}

/** The same interacting pair can be raised from either medicine's side; show it once. */
export function dedupeAlerts<T extends DisplayAlert>(alerts: readonly T[]): T[] {
  const seen = new Set<string>();
  return alerts.filter((a) => {
    const key = a.kind === "ALLERGY" ? `A|${a.allergen.toLowerCase()}` : `I|${[...a.between].map((b) => b.toLowerCase()).sort().join("|")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
