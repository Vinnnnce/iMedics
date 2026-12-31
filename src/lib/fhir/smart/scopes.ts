import { isResourceType, RESOURCE_TYPES, type ResourceType } from "../r4/store";

/** What a patient sees and can switch off on the consent screen. Each group is all-or-nothing. */
export const ACCESS_GROUPS = [
  { key: "profile", label: "Your name, date of birth and hospital number", types: ["Patient", "Practitioner"] },
  { key: "visits", label: "Appointments and completed consultations", types: ["Appointment", "Encounter"] },
  { key: "conditions", label: "Conditions and allergies", types: ["Condition", "AllergyIntolerance"] },
  { key: "results", label: "Released test results and reports", types: ["Observation", "DiagnosticReport", "ServiceRequest", "Specimen", "ImagingStudy", "DocumentReference", "Provenance"] },
  { key: "medicines", label: "Prescriptions", types: ["MedicationRequest"] },
] as const satisfies readonly { key: string; label: string; types: readonly ResourceType[] }[];
export type AccessGroupKey = (typeof ACCESS_GROUPS)[number]["key"];

/** Read-only patient scopes, SMART v1 (.read) and v2 (.rs). Anything else is refused. */
function scopeTypes(scope: string): readonly ResourceType[] {
  const match = /^patient\/(\*|[A-Za-z]+)\.(read|r|s|rs)$/.exec(scope);
  if (!match) return [];
  if (match[1] === "*") return RESOURCE_TYPES;
  return isResourceType(match[1]) ? [match[1]] : [];
}

export const requestedTypes = (scope: string): ResourceType[] => [...new Set(scope.split(/\s+/).flatMap(scopeTypes))];

export function requestedGroups(scope: string) {
  const types = new Set<string>(requestedTypes(scope));
  return ACCESS_GROUPS.filter((group) => group.types.some((type) => types.has(type)));
}

/** Never more than the app asked for, and only what the patient left ticked. */
export function grantedScopes(requested: string, allowed: readonly AccessGroupKey[]): string[] {
  const types = new Set<string>(requestedTypes(requested));
  return ACCESS_GROUPS.filter((group) => allowed.includes(group.key))
    .flatMap((group) => group.types.filter((type) => types.has(type)))
    .map((type) => `patient/${type}.rs`);
}
