import type { MedicalHistoryFormData } from "./validations";

type Values = Partial<Record<keyof MedicalHistoryFormData, unknown>>;

/** The form fields behind each tab of the medical history. */
const SECTION_FIELDS = {
  complaint: ["chiefComplaint"],
  symptoms: ["symptoms"],
  medications: ["medications"],
  wound: ["hasWound"],
  chronic: ["hasDiabetes", "hasStroke", "hasHeartAttack"],
  family: ["familyHistory"],
  past: ["pastHistory"],
  allergies: ["allergies"],
  lifestyle: ["smokingStatus", "smokingQuantity", "alcoholUse", "physicalActivity", "sleepPattern"],
  reproductive: ["pregnancies", "deliveries", "reproductiveComplications"],
  mental: ["mentalHealth"],
  immunizations: ["immunizations"],
} as const satisfies Record<string, readonly (keyof MedicalHistoryFormData)[]>;

export type SectionKey = keyof typeof SECTION_FIELDS;

const hasContent = (value: unknown) =>
  Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== "" && value !== false;

/** Whether a section has anything recorded, so clinicians can see what is still empty. */
export const isSectionRecorded = (values: Values, section: SectionKey) =>
  SECTION_FIELDS[section].some((field) => hasContent(values[field]));
