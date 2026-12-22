import { z } from "zod";

export const MODULES = ["STAFF", "DEPARTMENTS", "PATIENTS", "CLINICAL_DOCUMENTS", "DOCUMENT_TEMPLATES", "APPOINTMENTS", "CONSULTATIONS", "PRESCRIPTIONS", "LABORATORY", "DIAGNOSTICS", "PHARMACY", "NURSING", "EMERGENCY", "ADMISSIONS", "BILLING", "ANALYTICS", "AI", "TELEMEDICINE", "NOTIFICATIONS"] as const;

export const PLATFORM_STATES = ["ENABLED", "DISABLED", "MAINTENANCE", "PILOT", "INVITATION_ONLY", "READ_ONLY", "RESTRICTED"] as const;

export const SERVICE_TYPES = [
  "INDIVIDUAL_DOCTOR",
  "HOSPITAL",
  "LABORATORY",
  "DIAGNOSTIC_CENTRE",
  "PHARMACY",
  "PATIENT_PORTAL",
  "CENTRAL_PATIENT_RECORD",
] as const;

export const SERVICE_WORKFLOWS = {
  INDIVIDUAL_DOCTOR: ["PATIENTS", "APPOINTMENTS", "CONSULTATIONS", "LABORATORY", "DIAGNOSTICS", "PRESCRIPTIONS", "STAFF", "AI", "TELEMEDICINE", "NOTIFICATIONS"],
  HOSPITAL: ["PATIENTS", "APPOINTMENTS", "EMERGENCY", "ADMISSIONS", "NURSING", "LABORATORY", "DIAGNOSTICS", "PHARMACY", "CLINICAL_DOCUMENTS", "BILLING", "ANALYTICS"],
  LABORATORY: ["LABORATORY", "STAFF", "DEPARTMENTS", "BILLING", "ANALYTICS", "NOTIFICATIONS"],
  DIAGNOSTIC_CENTRE: ["APPOINTMENTS", "DIAGNOSTICS", "STAFF", "DEPARTMENTS", "BILLING", "ANALYTICS", "NOTIFICATIONS"],
  PHARMACY: ["PRESCRIPTIONS", "PHARMACY", "STAFF", "BILLING", "ANALYTICS", "NOTIFICATIONS"],
} as const;

export function serviceResourceForAccountType(accountType: string | null | undefined) {
  const account = accountType?.toLowerCase();
  return account ? ({
    patient: "PATIENT_PORTAL",
    doctor: "INDIVIDUAL_DOCTOR",
    laboratory: "LABORATORY",
    diagnostic_centre: "DIAGNOSTIC_CENTRE",
    hospital: "HOSPITAL",
    pharmacy: "PHARMACY",
  }[account] as typeof SERVICE_TYPES[number] | undefined) ?? null : null;
}

export function serviceResourceForFacilityType(facilityType: string | null | undefined) {
  const resources: Record<string, typeof SERVICE_TYPES[number]> = {
    HOSPITAL: "HOSPITAL",
    LABORATORY: "LABORATORY",
    DIAGNOSTIC_CENTRE: "DIAGNOSTIC_CENTRE",
    PHARMACY: "PHARMACY",
  };
  return facilityType ? resources[facilityType] ?? null : null;
}

export const CENTRAL_PATIENT_RECORD_MODULES = [
  "PATIENTS", "CLINICAL_DOCUMENTS", "APPOINTMENTS", "CONSULTATIONS", "PRESCRIPTIONS",
  "LABORATORY", "DIAGNOSTICS", "NURSING", "EMERGENCY", "ADMISSIONS",
] as const;

const SERVICE_WORKSPACE_PATHS = [
  "/facility", "/lab", "/doctor", "/patient", "/doctors/me", "/patients", "/cases",
  "/appointments", "/consultations", "/prescriptions", "/lab-orders", "/investigations",
] as const;

export function isServiceWorkspacePath(path: string) {
  const normalized = path.replace(/^\/api/, "").split("?")[0];
  return SERVICE_WORKSPACE_PATHS.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`));
}
export const policyRulesSchema = z.object({
  accountTypes: z.array(z.enum(["PATIENT", "DOCTOR", "LABORATORY", "DIAGNOSTIC_CENTRE", "HOSPITAL", "PHARMACY"])).max(30).default([]),
  facilityTypes: z.array(z.enum(["LABORATORY", "DIAGNOSTIC_CENTRE", "HOSPITAL", "PHARMACY"])).max(30).default([]),
  facilityIds: z.array(z.string().uuid()).max(100).default([]),
  roles: z.array(z.enum([
    "PATIENT", "DOCTOR", "LAB_SCIENTIST", "ADMIN", "OWNER", "FACILITY_MANAGER",
    "LAB_TECHNICIAN", "LAB_ASSISTANT", "PHLEBOTOMIST", "NURSE", "RADIOGRAPHER",
    "RECEPTIONIST", "ACCOUNTANT", "COMPLIANCE_OFFICER", "RADIOLOGIST",
    "DIAGNOSTIC_SPECIALIST", "PHARMACIST", "SURGEON", "DEPARTMENT_HEAD",
    "MEDICAL_RECORDS_OFFICER", "BILLING_OFFICER", "INSURANCE_OFFICER",
  ])).max(50).default([]),
  countries: z.array(z.string().length(2)).max(100).default([]),
  // The existing platform sells doctor subscriptions only. Never infer a facility entitlement.
  subscriptionPlans: z.array(z.string().uuid()).max(50).default([]),
  startsAt: z.iso.datetime().nullable().default(null),
  endsAt: z.iso.datetime().nullable().default(null),
  timezone: z.string().trim().min(1).max(80).default("UTC").refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Use a valid IANA time zone"),
  deniedActions: z.array(z.enum(["VIEW", "CREATE", "EDIT", "APPROVE", "SIGN", "DOWNLOAD", "PRINT"])).default([]),
  approvalRequired: z.boolean().default(false),
  emergencyOverride: z.boolean().default(false),
  approvalUserId: z.string().uuid().nullable().default(null),
}).refine((r) => !r.startsAt || !r.endsAt || r.startsAt < r.endsAt, "End date must follow start date");
export type PolicyRules = z.infer<typeof policyRulesSchema>;
export interface PolicyContext {
  accountType: string | null; role: string; facilityId?: string; facilityType?: string | null;
  country?: string | null; subscriptionPlanId?: string | null; facilityRole?: string | null;
}
export interface PolicyLike { mode: string; rules: unknown; }

export const GLOBAL_SWITCH_PREFIX = "global-switch.";

export function globalSwitchKey(resource: string) {
  return `${GLOBAL_SWITCH_PREFIX}${resource}`;
}

export function effectivePolicyRevisions<T extends PolicyLike & { key: string; revision: number }>(policies: readonly T[], now = new Date()): T[] {
  const selected = new Map<string, T>();
  for (const policy of [...policies].sort((a, b) => b.revision - a.revision)) {
    if (selected.has(policy.key)) continue;
    const parsed = policyRulesSchema.safeParse(policy.rules);
    if (!parsed.success || ((!parsed.data.startsAt || now >= new Date(parsed.data.startsAt)) && (!parsed.data.endsAt || now < new Date(parsed.data.endsAt)))) {
      selected.set(policy.key, policy);
    }
  }
  return [...selected.values()];
}

/** Every applicable policy intersects. No role, facility or platform-admin bypass. */
export function policyAllows(policy: PolicyLike, context: PolicyContext, action: string, now = new Date()): boolean {
  const parsed = policyRulesSchema.safeParse(policy.rules);
  if (!parsed.success) return false;
  const r = parsed.data;
  const matches = (values: readonly string[], value: string | null | undefined) => !values.length || Boolean(value && values.includes(value));
  // Every populated selector narrows the policy's target population. Empty selectors mean "not narrowed".
  const withinPopulation =
    matches(r.accountTypes, context.accountType) &&
    matches(r.facilityTypes, context.facilityType) &&
    matches(r.facilityIds, context.facilityId) &&
    (!r.roles.length || r.roles.some((role) => role === context.role) || Boolean(context.facilityRole && r.roles.some((role) => role === context.facilityRole))) &&
    matches(r.countries, context.country?.toUpperCase()) &&
    matches(r.subscriptionPlans, context.subscriptionPlanId);
  // Scheduled policy revisions are no-ops before their start and after their exclusive end.
  if ((r.startsAt && now < new Date(r.startsAt)) || (r.endsAt && now >= new Date(r.endsAt))) return true;

  if (!withinPopulation) {
    // Restricted-style policies fail closed outside their population; disabled
    // policies remain no-ops outside their explicit target.
    if (policy.mode === "DISABLED" || policy.mode === "READ_ONLY" || policy.mode === "ENABLED" || policy.mode === "MAINTENANCE") return true;
    return false;
  }
  if (policy.mode === "ENABLED") return true;
  if (policy.mode === "DISABLED") return ["VIEW", "DOWNLOAD", "PRINT"].includes(action);
  if (policy.mode === "READ_ONLY") return ["VIEW", "DOWNLOAD", "PRINT"].includes(action);
  if (policy.mode === "MAINTENANCE") return ["VIEW", "DOWNLOAD", "PRINT"].includes(action);
  if (policy.mode === "PILOT") return !r.deniedActions.includes(action as PolicyRules["deniedActions"][number]);
  if (policy.mode === "INVITATION_ONLY") return r.roles.length > 0 || r.facilityIds.length > 0 || r.subscriptionPlans.length > 0 || r.accountTypes.length > 0 || r.facilityTypes.length > 0 || r.countries.length > 0;
  return !r.deniedActions.includes(action as PolicyRules["deniedActions"][number]);
}

/** Central registry shared by API enforcement and navigation. Matching modules intersect, longest prefix first. */
const PATHS: [string, typeof MODULES[number]][] = [
  ["/facility/staff", "STAFF"], ["/facility/organization", "DEPARTMENTS"], ["/facility/departments", "DEPARTMENTS"],
  ["/facility/his/templates", "DOCUMENT_TEMPLATES"], ["/facility/document-templates", "DOCUMENT_TEMPLATES"],
  ["/facility/his/documents", "CLINICAL_DOCUMENTS"], ["/patient/hospital-documents", "CLINICAL_DOCUMENTS"],
  ["/patient/clinical-documents", "CLINICAL_DOCUMENTS"], ["/documents", "CLINICAL_DOCUMENTS"],
  ["/patient/medical-documents", "CLINICAL_DOCUMENTS"], ["/doctor/medical-documents", "CLINICAL_DOCUMENTS"],
  ["/patient/documents", "CLINICAL_DOCUMENTS"], ["/facility/documents", "CLINICAL_DOCUMENTS"], ["/workspace/documents", "CLINICAL_DOCUMENTS"],
  ["/files", "LABORATORY"], ["/patient/media", "DIAGNOSTICS"],
  ["/facility/documents", "CLINICAL_DOCUMENTS"], ["/patient/documents", "CLINICAL_DOCUMENTS"],
  ["/facility/his/nursing", "NURSING"], ["/facility/nursing", "NURSING"],
  ["/facility/his/medication-", "PRESCRIPTIONS"], ["/prescriptions", "PRESCRIPTIONS"],
  ["/clinical-notes", "CONSULTATIONS"], ["/patients", "PATIENTS"], ["/cases", "PATIENTS"],
  ["/lab/patients", "PATIENTS"], ["/patient/caregivers", "PATIENTS"],
  ["/patient/welfare", "PATIENTS"], ["/patient/reminders", "NOTIFICATIONS"],
  ["/facility/pharmacy", "PHARMACY"], ["/facility/his/formulary", "PHARMACY"],
  ["/facility/admissions", "ADMISSIONS"], ["/facility/his/beds", "ADMISSIONS"], ["/facility/his/wards", "ADMISSIONS"],
  ["/facility/his/emergency", "EMERGENCY"], ["/facility/his/encounters", "PATIENTS"], ["/facility/patients", "PATIENTS"],
  ["/facility/specimens", "LABORATORY"], ["/facility/lab-", "LABORATORY"], ["/lab-orders", "LABORATORY"], ["/lab-results", "LABORATORY"],
  ["/facility/diagnostic-", "DIAGNOSTICS"], ["/facility/his/media", "DIAGNOSTICS"],
  ["/facility/bookings", "APPOINTMENTS"], ["/facility-bookings", "APPOINTMENTS"], ["/appointments", "APPOINTMENTS"],
  ["/consultations", "CONSULTATIONS"], ["/ai", "AI"], ["/payments", "BILLING"],
  ["/notifications", "NOTIFICATIONS"], ["/facility/his/analytics", "ANALYTICS"],
  ["/lab/organization", "DEPARTMENTS"], ["/lab/staff-management", "STAFF"], ["/lab/clinical-documents/templates", "DOCUMENT_TEMPLATES"],
  ["/lab/document-templates", "DOCUMENT_TEMPLATES"], ["/lab/clinical-documents", "CLINICAL_DOCUMENTS"],
  ["/lab/documents", "CLINICAL_DOCUMENTS"], ["/lab/nursing", "NURSING"], ["/lab/pharmacy", "PHARMACY"],
  ["/lab/admissions", "ADMISSIONS"], ["/lab/wards", "ADMISSIONS"], ["/lab/emergency", "EMERGENCY"],
  ["/lab/orders", "LABORATORY"], ["/lab/specimens", "LABORATORY"], ["/lab/investigations", "DIAGNOSTICS"],
  ["/lab/examinations", "DIAGNOSTICS"], ["/lab/media", "DIAGNOSTICS"], ["/lab/bookings", "APPOINTMENTS"],
  ["/lab/his-analytics", "ANALYTICS"], ["/facility/analytics", "ANALYTICS"], ["/lab/analytics", "ANALYTICS"], ["/doctor/consultations", "CONSULTATIONS"], ["/doctor/ai-tools", "AI"],
  ["/patient/appointments", "APPOINTMENTS"], ["/patient/prescriptions", "PRESCRIPTIONS"],
  // Hospital intelligence upgrade: ICU, bed board, imaging viewer, inventory intelligence and structure follow their parent modules.
  ["/facility/his/icu", "ADMISSIONS"], ["/facility/his/bed-board", "ADMISSIONS"], ["/facility/imaging", "DIAGNOSTICS"], ["/imaging/shared", "DIAGNOSTICS"],
  ["/facility/his/pharmacy", "PHARMACY"], ["/facility/his/nursing", "NURSING"], ["/facility/departments", "DEPARTMENTS"],
  ["/lab/icu", "ADMISSIONS"], ["/lab/nursing-board", "NURSING"], ["/lab/hospital-structure", "DEPARTMENTS"], ["/lab/inventory-insights", "PHARMACY"], ["/lab/imaging", "DIAGNOSTICS"],
  ["/doctor/patients", "PATIENTS"], ["/doctor/admit", "PATIENTS"], ["/patient/cases", "PATIENTS"],
  ["/patient/case-file", "PATIENTS"], ["/patient/history", "PATIENTS"], ["/patient/records", "PATIENTS"],
  ["/doctor/records", "PATIENTS"], ["/facility/his/patients", "PATIENTS"], ["/facility/his/registration", "PATIENTS"],
  ["/lab/registration", "PATIENTS"], ["/lab/encounters", "PATIENTS"],
  ["/facility/his/billing", "BILLING"], ["/facility/his/coverage", "BILLING"], ["/lab/billing", "BILLING"],
  ["/lab/insurance", "BILLING"], ["/earnings", "BILLING"],
  ["/facility/investigations", "DIAGNOSTICS"], ["/investigations", "DIAGNOSTICS"], ["/diagnostics", "DIAGNOSTICS"],
  ["/doctor/diagnostics", "DIAGNOSTICS"], ["/patient/diagnostics", "DIAGNOSTICS"], ["/lab/results-reports", "DIAGNOSTICS"],
  ["/lab-tests", "LABORATORY"], ["/lab/lab-equipment", "LABORATORY"], ["/facility/his/lab", "LABORATORY"],
  ["/doctor/lab-requests", "LABORATORY"], ["/patient/orders", "LABORATORY"], ["/patient/results", "LABORATORY"],
  ["/doctor/prescriptions", "PRESCRIPTIONS"], ["/facility/his/eprescribing", "PRESCRIPTIONS"],
  ["/facility/his/interaction-rules", "PRESCRIPTIONS"], ["/patient/fulfilments", "PHARMACY"],
  ["/patient/pharmacies", "PHARMACY"], ["/doctor/booking-requests", "APPOINTMENTS"], ["/doctor/schedule", "APPOINTMENTS"],
  ["/patient/consult", "CONSULTATIONS"], ["/doctor/case-reports", "CONSULTATIONS"], ["/patient/case-reports", "CONSULTATIONS"],
  ["/conversations", "TELEMEDICINE"], ["/doctor/chat", "TELEMEDICINE"],
  ["/ai-", "AI"], ["/patient/assistant", "AI"], ["/facility/his/ai", "AI"], ["/facility/his/pharmacy/ask", "AI"],
  ["/investigations/ai-assist", "AI"], ["/workspace/assistance", "AI"],
  ["/lab-owner/team", "STAFF"], ["/lab/credentials", "STAFF"], ["/facility/credentials", "STAFF"],
  ["/facility/census", "ADMISSIONS"], ["/lab/census", "ADMISSIONS"], ["/lab/critical-alerts", "EMERGENCY"],
  ["/facility/organization", "STAFF"], ["/lab/organization", "STAFF"],
  ["/facility/his/ai/nursing", "NURSING"], ["/facility/his/ai/pharmacy", "PHARMACY"],
  ["/facility/his/pharmacy/ai-settings", "AI"],
  ["/investigations", "LABORATORY"], ["/facility/investigations", "LABORATORY"], ["/lab/investigations", "LABORATORY"],
  ["/lab/results-reports", "LABORATORY"], ["/caregiver/patients", "PATIENTS"],
  ["/facility/his/letterheads", "DOCUMENT_TEMPLATES"], ["/lab/letterheads", "DOCUMENT_TEMPLATES"],
];
export function modulesForPath(path: string) {
  const p = path.replace(/^\/api/, "").split("?")[0];
  const matched = [...PATHS].sort((a, b) => b[0].length - a[0].length)
    .filter(([prefix]) => p === prefix || p.startsWith(`${prefix}/`) || (prefix.endsWith("-") && p.startsWith(prefix)))
    .map(([, module]) => module);
  if (/^\/patients\/[^/]+\/history\/[^/]+\/ai(?:\/|$)/.test(p)) matched.unshift("AI");
  return [...new Set(matched)];
}
export function moduleForPath(path: string) {
  return modulesForPath(path)[0] ?? null;
}
