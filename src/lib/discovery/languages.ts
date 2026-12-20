/**
 * Consultation-language matching.
 *
 * A doctor's language proficiency is self-declared unless verified by the
 * platform. Matching therefore prefers the patient's highest-priority language
 * that the doctor can consult in, and never claims verification it does not have.
 */

export const LANGUAGE_PROFICIENCIES = ["NATIVE", "FLUENT", "PROFESSIONAL", "CONVERSATIONAL", "BASIC"] as const;
export type LanguageProficiency = (typeof LANGUAGE_PROFICIENCIES)[number];

export const PROFICIENCY_LABELS: Record<LanguageProficiency, string> = {
  NATIVE: "Native",
  FLUENT: "Fluent",
  PROFESSIONAL: "Professional proficiency",
  CONVERSATIONAL: "Conversational",
  BASIC: "Basic",
};

/**
 * Proficiency needed for a clinical consultation. Basic ability is not treated
 * as sufficient for discussing care, so such a match produces a warning.
 */
const CLINICAL_PROFICIENCY: readonly LanguageProficiency[] = ["NATIVE", "FLUENT", "PROFESSIONAL", "CONVERSATIONAL"];

export interface DoctorLanguage {
  code: string;
  name?: string;
  proficiency: LanguageProficiency;
  verified?: boolean;
}

export interface PatientLanguage {
  code: string;
  name?: string;
  /** 0 = primary, 1 = secondary, higher = additional. */
  rank: number;
  requiresInterpreter?: boolean;
}

export interface LanguageMatch {
  /** The patient language code that matched, or null when none matched. */
  code: string | null;
  doctorProficiency: LanguageProficiency | null;
  /** True when the doctor can hold a clinical consultation in that language. */
  clinicallyAdequate: boolean;
  /** Language names, for transparent recommendation reasons. */
  patientName: string | null;
  doctorName: string | null;
  reason: string | null;
}

/**
 * Find the best language match. Patient preference order wins: a primary
 * language is tried before a secondary one, even if the doctor's proficiency in
 * the secondary language is higher.
 */
export function matchConsultationLanguage(
  patientLanguages: readonly PatientLanguage[],
  doctorLanguages: readonly DoctorLanguage[],
): LanguageMatch {
  const ordered = [...patientLanguages].sort((a, b) => a.rank - b.rank);
  let limited: LanguageMatch | null = null;
  for (const patient of ordered) {
    const doctor = doctorLanguages.find((item) => item.code.toLowerCase() === patient.code.toLowerCase());
    if (!doctor) continue;
    const adequate = CLINICAL_PROFICIENCY.includes(doctor.proficiency);
    const patientName = patient.name ?? patient.code.toUpperCase();
    const doctorName = doctor.name ?? doctor.code.toUpperCase();
    const match: LanguageMatch = {
      code: patient.code,
      doctorProficiency: doctor.proficiency,
      clinicallyAdequate: adequate,
      patientName,
      doctorName,
      reason: adequate
        ? `Consults in ${doctorName}`
        : `Limited ${doctorName} proficiency — interpreter may be needed`,
    };
    // A later language the doctor can consult in clinically is a safer match
    // than the patient's preferred language at basic proficiency.
    if (adequate) return match;
    limited ??= match;
  }
  if (limited) return limited;
  return {
    code: null,
    doctorProficiency: null,
    clinicallyAdequate: false,
    patientName: null,
    doctorName: null,
    reason: null,
  };
}

/** Human summary used on provider cards and before booking. */
export function describeDoctorLanguages(languages: readonly DoctorLanguage[], limit = 3): string[] {
  return languages
    .slice()
    .sort((a, b) => LANGUAGE_PROFICIENCIES.indexOf(a.proficiency) - LANGUAGE_PROFICIENCIES.indexOf(b.proficiency))
    .slice(0, limit)
    .map((language) => `${language.name ?? language.code.toUpperCase()} — ${PROFICIENCY_LABELS[language.proficiency]}${language.verified ? " (verified)" : ""}`);
}

/** Language codes are stored lowercase; input is normalised before use. */
export function normalizeLanguageCode(code: string): string {
  return code.trim().toLowerCase().slice(0, 10);
}

export function isLanguageProficiency(value: string): value is LanguageProficiency {
  return (LANGUAGE_PROFICIENCIES as readonly string[]).includes(value);
}
