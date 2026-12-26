import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity, BadgeCheck, Building2, FileText, FlaskConical, HeartPulse, Lock, ShieldCheck, Stethoscope,
} from "lucide-react";
import { LEGAL_DISCLAIMER, LEGAL_META } from "@/lib/legal/types";
import { LEGAL_NAV_LINKS } from "@/lib/legal/types";
import { getPublicSection } from "@/lib/cms/store";

export const metadata: Metadata = {
  title: "About Medic1905",
  description:
    "What Medic1905 is, who it serves, and how it works — a Nigerian telemedicine platform connecting patients with verified doctors, hospitals, laboratories and diagnostic centres.",
};

const ACCOUNT_TYPES = [
  {
    icon: Stethoscope,
    title: "Doctors",
    description:
      "MDCN-registered practitioners offering video, chat and in-person consultations, with their own fees and availability.",
  },
  {
    icon: Building2,
    title: "Hospitals",
    description:
      "Registered healthcare organisations offering departments, branches and clinical services, with staff and referral management.",
  },
  {
    icon: FlaskConical,
    title: "Laboratories",
    description:
      "MLSCN-registered medical laboratories receiving orders, processing samples and releasing verified results.",
  },
  {
    icon: Activity,
    title: "Diagnostic centres",
    description:
      "Imaging and diagnostic facilities performing investigations and releasing reviewed reports.",
  },
  {
    icon: HeartPulse,
    title: "Patients",
    description:
      "People seeking care: one secure case file, booking, secure messaging, results and prescriptions.",
  },
];

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: "Verified providers",
    description:
      "Doctors, hospitals, laboratories and diagnostic centres are checked against their professional registrations before they are listed — MDCN, MLSCN, RRBN and CAC records as applicable.",
  },
  {
    icon: Lock,
    title: "Confidential by design",
    description:
      "Health records are visible only to the patient and the providers involved in their care, under the National Health Act 2014 and the Nigeria Data Protection Act 2023.",
  },
  {
    icon: FileText,
    title: "One secure health record",
    description:
      "Consultations, laboratory results, diagnostic reports and prescriptions are kept in one case file that the patient controls and can share with their care team.",
  },
];

export default async function AboutPage() {
  const intro = await getPublicSection("about", "hero").catch(() => null);
  const heading = intro?.content.heading || "About Medic1905";
  const subheading =
    intro?.content.subheading ||
    "Medic1905 is a Nigerian telemedicine platform that connects patients with verified doctors, hospitals, laboratories and diagnostic centres.";

  return (
    <div className="mx-auto w-full max-w-7xl space-y-16 px-4 py-10 sm:py-14 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-3xl border border-border bg-card px-6 py-10 sm:px-10 sm:py-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_70%_at_100%_0%,rgba(16,185,129,0.12),transparent),radial-gradient(45%_45%_at_0%_100%,rgba(14,165,233,0.08),transparent)]" />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">About Medic1905</p>
        <h1 className="mt-4 max-w-4xl text-4xl font-extrabold leading-tight tracking-tight text-balance sm:text-5xl">{heading}</h1>
        <p className="mt-5 max-w-3xl text-lg leading-relaxed text-muted-foreground">{subheading}</p>
        <div className="mt-8 max-w-4xl rounded-2xl border border-border bg-background/80 p-5 text-sm leading-relaxed text-muted-foreground sm:p-6">
          <p className="font-semibold text-foreground">A technology platform, not a medical provider</p>
          <p className="mt-2">
            The doctors, hospitals, laboratories and diagnostic centres on Medic1905 are independent,
            licensed professionals and organisations, each responsible for the clinical care they deliver.
            Our role is to make quality care in Nigeria easier to find, book, pay for and follow up.
          </p>
        </div>
      </header>

      <section aria-labelledby="about-accounts" className="space-y-6">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">The care network</p>
          <h2 id="about-accounts" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Who uses Medic1905</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ACCOUNT_TYPES.map((type) => (
            <article key={type.title} className="rounded-2xl border border-border bg-card p-5 transition-colors hover:border-foreground/30">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
                <type.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-foreground">{type.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{type.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="about-principles" className="space-y-6">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Built around trust</p>
          <h2 id="about-principles" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">How we work</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {PRINCIPLES.map((principle, index) => (
            <article key={principle.title} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
                  <principle.icon className="h-5 w-5" />
                </span>
                <span className="text-xs font-semibold text-muted-foreground" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              </div>
              <h3 className="mt-4 text-base font-semibold text-foreground">{principle.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{principle.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="about-contact" className="grid gap-5 rounded-3xl border border-border bg-muted/40 p-6 sm:p-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Need to reach us?</p>
          <h2 id="about-contact" className="mt-2 text-2xl font-bold tracking-tight">Contact and legal</h2>
        </div>
        <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
          <p className="flex items-start gap-2">
            <BadgeCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            Operated by the platform operator, a Nigerian-registered entity (registration details displayed on the platform once confirmed).
          </p>
          <p>
            All questions, including support, legal, privacy and data requests:{" "}
            <a className="font-medium text-foreground underline underline-offset-4" href={`mailto:${LEGAL_META.contactEmail}`}>{LEGAL_META.contactEmail}</a>
          </p>
          <nav aria-label="Legal pages" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-4">
            {LEGAL_NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="font-medium text-foreground underline-offset-4 hover:underline">
                {link.label}
              </Link>
            ))}
          </nav>
          <p className="border-t border-border pt-4 text-xs">{LEGAL_DISCLAIMER}</p>
        </div>
      </section>
    </div>
  );
}
