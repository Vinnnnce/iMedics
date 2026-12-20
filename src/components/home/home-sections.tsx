"use client";

import { useState } from "react";
import Image from "next/image";
import { PublicEntryLink as Link } from "@/components/shared/public-entry-link";
import { ArrowRight, Check, Lock } from "lucide-react";
import { IMEDICS_ICONS } from "@/components/home/imedics-icons";
import { Reveal } from "@/components/home/reveal";
import {
  IMEDICS_ECOSYSTEM_FLOW, IMEDICS_ECOSYSTEM_NODES, IMEDICS_PLATFORM_MODULES, IMEDICS_TRUST_PILLARS,
  type ImedicsPlatformTone,
} from "@/lib/home/imedics-home-content";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const primaryBtn = `inline-flex items-center justify-center gap-2 rounded-full bg-foreground px-6 py-3 text-sm font-semibold text-background transition-opacity hover:opacity-85 ${focusRing}`;
const secondaryBtn = `inline-flex items-center justify-center gap-2 rounded-full border border-border bg-background/60 px-6 py-3 text-sm font-semibold transition-colors hover:bg-accent ${focusRing}`;

const TONES: Record<ImedicsPlatformTone, { panel: string; chip: string; dot: string }> = {
  emerald: { panel: "bg-emerald-500/[0.07] border-emerald-500/25", chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  sky: { panel: "bg-sky-500/[0.07] border-sky-500/25", chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300", dot: "bg-sky-500" },
  violet: { panel: "bg-violet-500/[0.07] border-violet-500/25", chip: "bg-violet-500/15 text-violet-700 dark:text-violet-300", dot: "bg-violet-500" },
  amber: { panel: "bg-amber-500/[0.08] border-amber-500/30", chip: "bg-amber-500/15 text-amber-800 dark:text-amber-300", dot: "bg-amber-500" },
  rose: { panel: "bg-rose-500/[0.07] border-rose-500/25", chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300", dot: "bg-rose-500" },
  teal: { panel: "bg-teal-500/[0.07] border-teal-500/25", chip: "bg-teal-500/15 text-teal-700 dark:text-teal-300", dot: "bg-teal-500" },
};

const SECTION = "mx-auto w-full max-w-7xl px-4 lg:px-8";

export function SectionHeading({ id, eyebrow, title, description }: { id: string; eyebrow: string; title: string; description?: string }) {
  return (
    <div className="max-w-3xl">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-3xl font-bold tracking-tight text-balance md:text-4xl">{title}</h2>
      {description && <p className="mt-4 text-base leading-relaxed text-muted-foreground">{description}</p>}
    </div>
  );
}

export interface HeroContent {
  eyebrow: string;
  heading: string;
  subheading: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  imageUrl: string;
  imageAlt: string;
}

const HERO_DEFAULTS: HeroContent = {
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
};

/** Hero copy can be overridden by the CMS; the component keeps safe defaults. */
export function Hero({ content }: { content?: Partial<HeroContent> }) {
  const hero = { ...HERO_DEFAULTS, ...Object.fromEntries(Object.entries(content ?? {}).filter(([, v]) => typeof v === "string" && v.length > 0)) };
  return (
    <section aria-labelledby="welcome-heading" className="relative overflow-hidden border-b border-border/60">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_85%_0%,rgba(16,185,129,0.10),transparent),radial-gradient(40%_40%_at_0%_100%,rgba(14,165,233,0.08),transparent)]" />
      <div className={`${SECTION} relative grid items-center gap-12 pb-16 pt-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pb-24 lg:pt-20`}>
        <div>
          {hero.eyebrow && (
            <p className="mb-4 inline-flex items-center rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {hero.eyebrow}
            </p>
          )}
          <h1 id="welcome-heading" className="text-4xl font-extrabold leading-[1.05] tracking-tight text-balance sm:text-5xl xl:text-6xl">
            {hero.heading}
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            {hero.subheading}
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {hero.primaryLabel && hero.primaryHref && (
              <Link href={hero.primaryHref} data-testid="link-hero-get-started" className={primaryBtn}>
                {hero.primaryLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            {hero.secondaryLabel && hero.secondaryHref && (
              <Link href={hero.secondaryHref} data-testid="link-hero-explore" className={secondaryBtn}>{hero.secondaryLabel}</Link>
            )}
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-xl">
          <div className="relative aspect-4/5 overflow-hidden rounded-3xl border border-border shadow-[0_24px_60px_-24px_rgba(0,0,0,0.35)] sm:aspect-5/4 lg:aspect-4/5">
            {/^https?:\/\//.test(hero.imageUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element -- administrator-supplied remote URLs are not in next.config remotePatterns
              <img src={hero.imageUrl} alt={hero.imageAlt} className="h-full w-full object-cover" />
            ) : (
              <Image
                src={hero.imageUrl}
                alt={hero.imageAlt}
                fill
                priority
                sizes="(max-width: 1024px) 90vw, 45vw"
                className="object-cover"
              />
            )}
          </div>
          {/* Illustrative platform preview: labels only, no patient data or statistics. */}
          <div
            aria-label="Platform preview: one case file connecting consultations, results, imaging and prescriptions"
            role="img"
            className="absolute -bottom-6 left-3 right-3 rounded-2xl border border-border bg-background/95 p-4 shadow-xl backdrop-blur sm:left-auto sm:right-[-1.5rem] sm:w-72"
          >
            <p className="flex items-center gap-2 text-xs font-semibold">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Electronic case file
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-2 text-[11px] font-medium text-muted-foreground" aria-hidden="true">
              {["Consultations", "Lab results", "Imaging", "Prescriptions"].map((item, i) => (
                <li key={item} className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5">
                  <span className={`h-1.5 w-1.5 rounded-full ${["bg-sky-500", "bg-amber-500", "bg-rose-500", "bg-teal-500"][i]}`} />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export function EcosystemSection() {
  const nodes = IMEDICS_ECOSYSTEM_NODES;
  return (
    <section id="ecosystem" aria-labelledby="ecosystem-heading" className={`${SECTION} pt-24`}>
      <Reveal>
        <SectionHeading
          id="ecosystem-heading"
          eyebrow="The ecosystem"
          title="One platform. Every part of the care journey."
          description="Patients, professionals and facilities work from the same secure foundation, so information moves with the patient instead of being retyped, faxed or lost."
        />
      </Reveal>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {nodes.map((node, i) => {
          const Icon = IMEDICS_ICONS[node.icon];
          return (
            <Reveal key={node.key} delay={(i % 4) * 60}>
              <div className="h-full rounded-2xl border border-border bg-card p-5 transition-colors hover:border-foreground/40" data-testid={`ecosystem-${node.key}`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent" aria-hidden="true"><Icon className="h-5 w-5" /></span>
                <h3 className="mt-4 text-base font-semibold">{node.label}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{node.description}</p>
              </div>
            </Reveal>
          );
        })}
      </div>
      <Reveal className="mt-4">
        <div className="rounded-3xl border border-border bg-foreground p-6 text-background md:p-10">
          <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-center">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold"><Lock className="h-4 w-4" aria-hidden="true" /> How information flows</p>
              <p className="mt-3 text-2xl font-bold tracking-tight md:text-3xl">Shared securely, only with those authorised.</p>
            </div>
            <ol className="space-y-3">
              {IMEDICS_ECOSYSTEM_FLOW.map((step, i) => (
                <li key={step} className="flex gap-3 text-sm leading-relaxed opacity-90">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-background/40 text-xs font-semibold">{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

export function PlatformShowcase() {
  const [active, setActive] = useState(0);
  const modules = IMEDICS_PLATFORM_MODULES;
  const current = modules[active];
  const tone = TONES[current.tone];
  const Icon = IMEDICS_ICONS[current.icon];

  const onKey = (event: React.KeyboardEvent, index: number) => {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % modules.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + modules.length) % modules.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = modules.length - 1;
    else return;
    event.preventDefault();
    setActive(next);
    document.getElementById(`platform-tab-${modules[next].key}`)?.focus();
  };

  return (
    <section id="platform" aria-labelledby="platform-heading" className={`${SECTION} pt-24`}>
      <Reveal>
        <SectionHeading
          id="platform-heading"
          eyebrow="The platform"
          title="Purpose-built intelligence for every role."
          description="Each module has its own workflow and shares one patient record underneath."
        />
      </Reveal>
      <div role="tablist" aria-label="Platform modules" className="mt-10 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none]">
        {modules.map((module, i) => (
          <button
            key={module.key}
            id={`platform-tab-${module.key}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls={`platform-panel-${module.key}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(event) => onKey(event, i)}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${focusRing} ${
              i === active ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {module.tab}
          </button>
        ))}
      </div>
      <div
        id={`platform-panel-${current.key}`}
        role="tabpanel"
        aria-labelledby={`platform-tab-${current.key}`}
        className={`mt-4 grid gap-8 rounded-3xl border p-6 transition-colors duration-500 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:p-10 ${tone.panel}`}
      >
        <div>
          <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${tone.chip}`} aria-hidden="true"><Icon className="h-5 w-5" /></span>
          <h3 className="mt-5 text-2xl font-bold tracking-tight md:text-3xl">{current.title}</h3>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">{current.summary}</p>
          <Link href={current.cta.href} className={`${primaryBtn} mt-7`}>
            {current.cta.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <ul className="grid content-start gap-2.5 sm:grid-cols-2">
          {current.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-background/70 px-3.5 py-3 text-sm font-medium">
              <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${tone.chip}`} aria-hidden="true"><Check className="h-3 w-3" /></span>
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function TrustSection() {
  return (
    <section id="trust" aria-labelledby="trust-heading" className={`${SECTION} pt-24`}>
      <Reveal>
        <SectionHeading
          id="trust-heading"
          eyebrow="Trust and safety"
          title="Built for the responsibility of healthcare."
          description="Medic1905 does not publish testimonials or statistics it cannot verify. Patient and provider stories appear here only when they are authentic and authorised."
        />
      </Reveal>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {IMEDICS_TRUST_PILLARS.map((pillar, i) => {
          const Icon = IMEDICS_ICONS[pillar.icon];
          return (
            <Reveal key={pillar.title} delay={(i % 3) * 60}>
              <div className="h-full rounded-2xl border border-border bg-card p-6">
                <Icon className="h-5 w-5" aria-hidden="true" />
                <h3 className="mt-4 text-base font-semibold">{pillar.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{pillar.description}</p>
              </div>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section aria-labelledby="final-cta-heading" className={`${SECTION} pt-24`}>
      <Reveal>
        <div className="relative isolate overflow-hidden rounded-3xl bg-foreground text-background">
          <Image
            src="/home/patients-consultation.jpg"
            alt=""
            fill
            sizes="(max-width: 1280px) 100vw, 1200px"
            className="-z-10 object-cover opacity-25"
            loading="lazy"
          />
          <div className="max-w-2xl p-8 md:p-14">
            <h2 id="final-cta-heading" className="text-3xl font-bold tracking-tight text-balance md:text-5xl">Join the connected healthcare network.</h2>
            <p className="mt-4 text-base leading-relaxed opacity-85">
              Create your account to manage your health records, or register as a doctor or facility
              and bring your practice online.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/auth/signup" data-testid="link-final-signup" className={`inline-flex items-center justify-center rounded-full bg-background px-6 py-3 text-sm font-semibold text-foreground transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background`}>
                Create account
              </Link>
              <Link href="/auth/login" data-testid="link-final-login" className="inline-flex items-center justify-center rounded-full border border-background/50 px-6 py-3 text-sm font-semibold transition-colors hover:border-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background">
                Log in
              </Link>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
