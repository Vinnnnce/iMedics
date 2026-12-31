/** Code systems. A code is only labelled with an international system when it really is one. */
export const SYSTEMS = {
  loinc: "http://loinc.org",
  ucum: "http://unitsofmeasure.org",
  icd10: "http://hl7.org/fhir/sid/icd-10",
  icd11: "http://id.who.int/icd/release/11/mms",
  localLab: "https://medic1905.com/fhir/CodeSystem/lab-code",
  caseNumber: "urn:imedics:case-number",
  observationCategory: "http://terminology.hl7.org/CodeSystem/observation-category",
  actCode: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
} as const;

const LOINC_CODE = /^\d{1,7}-\d$/;

export function labCoding(code: string, display: string) {
  return { system: LOINC_CODE.test(code) ? SYSTEMS.loinc : SYSTEMS.localLab, code, display };
}

/** Units we can state as UCUM with confidence. Anything else is sent as free text. */
const UCUM_UNITS = new Set([
  "%", "g/dL", "g/L", "mg/dL", "mg/L", "ug/dL", "ng/mL", "pg/mL", "mmol/L", "umol/L", "mmol/mol",
  "U/L", "[IU]/L", "m[IU]/L", "mm/h", "mm[Hg]", "fL", "pg", "10*3/uL", "10*6/uL", "10*9/L", "10*12/L",
]);

export function quantity(value: number, unit: string | null | undefined) {
  if (!unit) return { value };
  return UCUM_UNITS.has(unit) ? { value, unit, system: SYSTEMS.ucum, code: unit } : { value, unit };
}

export function icdSystem(releaseSystem: string | null | undefined): string | undefined {
  const name = releaseSystem?.toUpperCase().replace(/[^A-Z0-9]/g, "") ?? "";
  if (name.startsWith("ICD11")) return SYSTEMS.icd11;
  if (name.startsWith("ICD10")) return SYSTEMS.icd10;
  return undefined;
}
