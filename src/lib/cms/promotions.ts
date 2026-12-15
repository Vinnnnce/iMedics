/**
 * Promotional slots shared by the public header, authentication screens and
 * dashboard sidebars. A slot is filled by an active Ad row; until an
 * administrator publishes one, the platform's own announcement below is shown.
 * Defaults are first-party product messages, never invented partner claims.
 */

export type PromoSlot =
  | "NAVBAR_SERVICES"
  | "NAVBAR_PLATFORM"
  | "NAVBAR_RESOURCES"
  | "NAVBAR_ABOUT"
  | "LOGIN"
  | "SIGNUP"
  | "SIDEBAR_PATIENT"
  | "SIDEBAR_DOCTOR"
  | "SIDEBAR_FACILITY"
  | "FOOTER";

export interface Promotion {
  id: string | null;
  slot: PromoSlot;
  label: string | null;
  title: string;
  content: string;
  ctaLabel: string;
  href: string;
  imageUrl: string | null;
  /** First-party platform message rather than a paid placement. */
  house: boolean;
}

type DefaultPromotion = Omit<Promotion, "slot" | "house" | "id" | "imageUrl">;

const DEFAULTS: Record<PromoSlot, DefaultPromotion> = {
  NAVBAR_SERVICES: {
    label: "One record",
    title: "Every result, prescription and note in one case file",
    content: "Patients and their authorised care team work from the same timeline.",
    ctaLabel: "Explore health records",
    href: "/patient/records",
  },
  NAVBAR_PLATFORM: {
    label: "For facilities",
    title: "Hospital operations without the paper chase",
    content: "Departments, admissions, laboratory, pharmacy and analytics in one workspace.",
    ctaLabel: "See facility tools",
    href: "/hospitals",
  },
  NAVBAR_RESOURCES: {
    label: "Free to read",
    title: "Emergency and CPR guides",
    content: "Step-by-step first-response guidance, available without an account.",
    ctaLabel: "Open emergency guides",
    href: "/emergency",
  },
  NAVBAR_ABOUT: {
    label: "Our mission",
    title: "Technology that supports clinical judgement",
    content: "How Medic1905 connects care without replacing the professional in the room.",
    ctaLabel: "Read our mission",
    href: "/mission",
  },
  LOGIN: {
    label: "Medic1905",
    title: "Your care, your team, your records.",
    content: "Sign in to see appointments, results, prescriptions and messages in one secure place.",
    ctaLabel: "Explore the platform",
    href: "/",
  },
  SIGNUP: {
    label: "New account",
    title: "Start with a secure account.",
    content: "Choose a patient, doctor or facility account. Verification depends on the account type.",
    ctaLabel: "Read about Medic1905",
    href: "/about",
  },
  SIDEBAR_PATIENT: {
    label: "Patient guide",
    title: "Prepare for your next consultation",
    content: "Bring your medication list, recent results and the questions you want answered.",
    ctaLabel: "Open health records",
    href: "/patient/records",
  },
  SIDEBAR_DOCTOR: {
    label: "Clinical workflow",
    title: "Review results before the consultation",
    content: "Laboratory and imaging reports are grouped in the patient timeline.",
    ctaLabel: "Open results",
    href: "/doctor/lab-requests",
  },
  SIDEBAR_FACILITY: {
    label: "Operations",
    title: "Keep critical alerts visible",
    content: "Credential expiry, critical results and referrals are surfaced in one queue.",
    ctaLabel: "Open dashboard",
    href: "/lab/dashboard",
  },
  FOOTER: {
    label: "Medic1905",
    title: "Care that stays connected",
    content: "One secure record for patients, doctors, hospitals, laboratories and pharmacies.",
    ctaLabel: "Get started",
    href: "/auth/signup",
  },
};

export function defaultPromotion(slot: PromoSlot): Promotion {
  return { id: null, slot, imageUrl: null, house: true, ...DEFAULTS[slot] };
}

/** Only http(s) destinations from the database are ever rendered as links. */
export function safeHref(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}
