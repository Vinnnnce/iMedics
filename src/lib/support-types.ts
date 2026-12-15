import type { SupportTicketType } from "@prisma/client";

// Client-safe constants for support tickets. Kept apart from lib/support.ts, which uses node:crypto,
// so that browser code (the contact form) can import them without pulling Node-only modules into the bundle.

export const SUPPORT_TYPES = [
  "CONTACT", "TECHNICAL", "ACCOUNT", "DATA_CORRECTION", "SECURITY", "CLINICAL_SAFETY", "FEEDBACK", "FACILITY_ONBOARDING",
] as const satisfies readonly SupportTicketType[];

export const SUPPORT_TYPE_LABELS: Record<SupportTicketType, string> = {
  CONTACT: "General question",
  TECHNICAL: "Technical problem",
  ACCOUNT: "Account help",
  DATA_CORRECTION: "Incorrect information in a record",
  SECURITY: "Suspected unauthorised access or security concern",
  CLINICAL_SAFETY: "Patient safety concern",
  FEEDBACK: "Feedback or suggestion",
  FACILITY_ONBOARDING: "Setting up a facility",
};

/** Types that anonymous visitors may file. Record-related reports need a signed-in, identified reporter. */
export const PUBLIC_SUPPORT_TYPES = ["CONTACT", "TECHNICAL", "ACCOUNT", "FEEDBACK", "FACILITY_ONBOARDING", "SECURITY"] as const;
