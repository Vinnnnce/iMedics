import { CASE_FILE_FOLDERS } from "@/lib/case-file/folders";
import { CAREGIVER_SCOPES, type CaregiverScope } from "./rules";

/** Plain-language names for each shareable section, in the order patients see them. */
const FOLDER_TITLE = new Map<string, string>(CASE_FILE_FOLDERS.map((f) => [f.key, f.title]));

export function scopeLabel(scope: string): string {
  return scope === "prescriptions" ? "Prescriptions" : FOLDER_TITLE.get(scope) ?? scope;
}

export const SCOPE_OPTIONS: { value: CaregiverScope; label: string }[] = CAREGIVER_SCOPES.map((value) => ({ value, label: scopeLabel(value) }));

export const STATUS_LABEL: Record<string, string> = {
  PENDING: "Waiting for them to accept",
  ACTIVE: "Has access",
  EXPIRED: "Expired",
  REVOKED: "Access ended",
  DECLINED: "Declined",
};
