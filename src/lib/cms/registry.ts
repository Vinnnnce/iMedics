/**
 * Code-side registry of editable website pages and their default sections.
 *
 * The registry is the contract between the code and the CMS: a page or section
 * is only editable if it is declared here, which keeps the editor from writing
 * arbitrary keys the public pages never read. Defaults are plain copy already
 * present on the site, so a fresh database renders exactly as before until an
 * administrator publishes a change.
 */

import type { SiteSectionType } from "@prisma/client";

export interface SectionDefinition {
  key: string;
  label: string;
  type: SiteSectionType;
  description: string;
  defaultContent: Record<string, string>;
  /** Whether this section is rendered by a public page today. */
  wired: boolean;
}

export interface PageDefinition {
  key: string;
  path: string;
  title: string;
  description: string;
  sections: SectionDefinition[];
}

const HERO_FIELDS = "Heading, subheading, calls to action";

export const SITE_PAGES: readonly PageDefinition[] = [
  {
    key: "home",
    path: "/",
    title: "Homepage",
    description: "The public landing page shown to signed-out visitors.",
    sections: [
      {
        key: "hero",
        label: "Hero",
        type: "HERO",
        description: HERO_FIELDS,
        wired: true,
        defaultContent: {
          eyebrow: "Telemedicine",
          heading: "See a doctor online, wherever you are.",
          subheading:
            "Medic1905 connects you with verified healthcare professionals through secure video and chat consultations, follow-up care and prescriptions where supported — no travel required.",
          primaryLabel: "Book a consultation",
          primaryHref: "/doctors",
          secondaryLabel: "How it works",
          secondaryHref: "#how-it-works",
          imageUrl: "/home/hero-consultation.jpg",
          imageAlt: "A doctor speaking with a patient during a video consultation",
        },
      },
      {
        key: "announcement",
        label: "Announcement banner",
        type: "IMAGE_BANNER",
        description: "Optional campaign banner below the hero. Hidden when empty.",
        wired: false,
        defaultContent: {
          label: "",
          heading: "",
          description: "",
          ctaLabel: "",
          ctaHref: "",
        },
      },
    ],
  },
  {
    key: "about",
    path: "/about",
    title: "About Medic1905",
    description: "Company introduction, who the platform serves and our principles.",
    sections: [
      {
        key: "hero",
        label: "Page introduction",
        type: "HERO",
        description: HERO_FIELDS,
        wired: true,
        defaultContent: {
          eyebrow: "About Medic1905",
          heading: "Healthcare that connects, instead of fragmenting.",
          subheading:
            "Medic1905 is a Nigerian telemedicine platform that connects patients with verified doctors, hospitals, laboratories and diagnostic centres — from finding a provider and booking a consultation, to ordering laboratory tests, receiving diagnostic reports and managing a secure health record in one place.",
          primaryLabel: "",
          primaryHref: "",
          secondaryLabel: "",
          secondaryHref: "",
          imageUrl: "",
          imageAlt: "",
        },
      },
    ],
  },
  {
    key: "mission",
    path: "/mission",
    title: "Our Mission",
    description: "Mission, vision, values and the principles behind the platform.",
    sections: [
      {
        key: "hero",
        label: "Mission statement",
        type: "HERO",
        description: HERO_FIELDS,
        wired: true,
        defaultContent: {
          eyebrow: "Our mission",
          heading: "Make quality healthcare easier to reach, understand and continue.",
          subheading:
            "We build the connective layer between patients and the professionals and facilities who care for them: one secure record, clear workflows and technology that supports clinical judgement rather than replacing it.",
          primaryLabel: "Explore the platform",
          primaryHref: "/#platform",
          secondaryLabel: "Contact us",
          secondaryHref: "/contact",
          imageUrl: "",
          imageAlt: "",
        },
      },
      {
        key: "values",
        label: "Our values",
        type: "CARD_GRID",
        description: "Three to six short value statements.",
        wired: true,
        defaultContent: {
          heading: "What guides the platform",
          description:
            "Healthcare software carries a duty of care. These principles shape what we build and what we refuse to build.",
          card1Title: "Patient-centred by default",
          card1Description:
            "Patients can see, control and share their own health information. Access is granted for a purpose, not assumed.",
          card2Title: "Clinical judgement first",
          card2Description:
            "Software supports professionals with structured information. It does not diagnose, prescribe or replace clinical responsibility.",
          card3Title: "Accessible and accountable",
          card3Description:
            "Clear language, keyboard-accessible controls and audit trails make the platform usable and answerable in real care settings.",
        },
      },
    ],
  },
  {
    key: "team",
    path: "/team",
    title: "Medic1905 Team",
    description: "Public team profiles managed by the Medic1905 administrators.",
    sections: [
      {
        key: "members",
        label: "Team members",
        type: "CARD_GRID",
        description: "Add, update and remove public team profiles.",
        wired: true,
        defaultContent: { heading: "Medic1905 Team", description: "Meet the people behind Medic1905.", members: "[]" },
      },
    ],
  },
  {
    key: "pricing",
    path: "/pricing",
    title: "Pricing",
    description: "Subscription plan introduction and billing notes.",
    sections: [
      {
        key: "hero",
        label: "Page introduction",
        type: "HERO",
        description: HERO_FIELDS,
        wired: false,
        defaultContent: {
          eyebrow: "Pricing",
          heading: "Plans that fit how you practise.",
          subheading:
            "Subscription options for independent doctors, hospitals, laboratories, diagnostic centres and pharmacies. Plan prices and limits are configured in the Super Admin console.",
          primaryLabel: "",
          primaryHref: "",
          secondaryLabel: "",
          secondaryHref: "",
          imageUrl: "",
          imageAlt: "",
        },
      },
    ],
  },
  {
    key: "contact",
    path: "/contact",
    title: "Contact Us",
    description: "Department routing and response expectations.",
    sections: [
      {
        key: "hero",
        label: "Page introduction",
        type: "HERO",
        description: HERO_FIELDS,
        wired: false,
        defaultContent: {
          eyebrow: "Contact",
          heading: "Talk to the right team.",
          subheading:
            "Choose a department so your enquiry reaches the people who can help. For a medical emergency, contact your local emergency service — do not use this form.",
          primaryLabel: "",
          primaryHref: "",
          secondaryLabel: "",
          secondaryHref: "",
          imageUrl: "",
          imageAlt: "",
        },
      },
    ],
  },
  {
    key: "emergency",
    path: "/emergency",
    title: "Emergency & CPR Guides",
    description: "Emergency resource introduction and review notice.",
    sections: [
      {
        key: "notice",
        label: "Emergency notice",
        type: "RICH_TEXT",
        description: "Shown above the emergency guides. Keep it short and factual.",
        wired: false,
        defaultContent: {
          heading: "In an emergency, call your local emergency number first.",
          body:
            "These guides support education and first response. They do not replace emergency services, dispatcher instructions or certified training. Emergency numbers are configured for your region.",
        },
      },
    ],
  },
  {
    key: "login",
    path: "/auth/login",
    title: "Login",
    description: "Promotional panel on the sign-in screen.",
    sections: [
      {
        key: "promo",
        label: "Sign-in promotion",
        type: "IMAGE_BANNER",
        description: "A single, non-intrusive promotion beside the sign-in form.",
        wired: true,
        defaultContent: {
          label: "Medic1905",
          heading: "Your care, your team, your records.",
          description:
            "Sign in to see appointments, results, prescriptions and messages in one secure place.",
          ctaLabel: "Explore the platform",
          ctaHref: "/",
        },
      },
    ],
  },
  {
    key: "signup",
    path: "/auth/signup",
    title: "Sign up",
    description: "Promotional panel on the registration screen.",
    sections: [
      {
        key: "promo",
        label: "Registration promotion",
        type: "IMAGE_BANNER",
        description: "A single, non-intrusive promotion beside the registration form.",
        wired: true,
        defaultContent: {
          label: "New account",
          heading: "Start with a secure account.",
          description:
            "Choose a patient, doctor or facility account. Verification requirements depend on the account type.",
          ctaLabel: "Read about Medic1905",
          ctaHref: "/about",
        },
      },
    ],
  },
];

export function pageDefinition(key: string): PageDefinition | undefined {
  return SITE_PAGES.find((page) => page.key === key);
}

export function sectionDefinition(pageKey: string, sectionKey: string): SectionDefinition | undefined {
  return pageDefinition(pageKey)?.sections.find((section) => section.key === sectionKey);
}

/** Read a string from a JSON content object without trusting its shape. */
export function text(content: unknown, key: string, fallback = ""): string {
  if (!content || typeof content !== "object" || Array.isArray(content)) return fallback;
  const value = (content as Record<string, unknown>)[key];
  return typeof value === "string" ? value : fallback;
}

/** Merge stored content over the registry defaults so new fields appear safely. */
export function withDefaults(defaults: Record<string, string>, content: unknown): Record<string, string> {
  const merged: Record<string, string> = { ...defaults };
  if (content && typeof content === "object" && !Array.isArray(content)) {
    for (const [key, value] of Object.entries(content as Record<string, unknown>)) {
      if (typeof value === "string") merged[key] = value;
    }
  }
  return merged;
}
