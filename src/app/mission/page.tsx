import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getPublicSection } from "@/lib/cms/store";

export const metadata: Metadata = {
  title: "Our mission — Medic1905",
  description:
    "Why Medic1905 exists: one secure health record, clear workflows and technology that supports clinical judgement rather than replacing it.",
  alternates: { canonical: "/mission" },
};

const VALUE_KEYS = [1, 2, 3] as const;

export default async function MissionPage() {
  const [hero, values] = await Promise.all([
    getPublicSection("mission", "hero").catch(() => null),
    getPublicSection("mission", "values").catch(() => null),
  ]);

  const heading = hero?.content.heading || "Make quality healthcare easier to reach, understand and continue.";
  const subheading =
    hero?.content.subheading ||
    "We build the connective layer between patients and the professionals and facilities who care for them.";
  const valuesHeading = values?.content.heading || "What guides the platform";
  const valuesDescription = values?.content.description || "";

  const cards = VALUE_KEYS.map((index) => ({
    title: values?.content[`card${index}Title`] ?? "",
    description: values?.content[`card${index}Description`] ?? "",
  })).filter((card) => card.title);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-16 px-4 py-10 sm:py-14 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-3xl border border-border bg-card px-6 py-10 sm:px-10 sm:py-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_70%_at_100%_0%,rgba(16,185,129,0.12),transparent),radial-gradient(45%_45%_at_0%_100%,rgba(14,165,233,0.08),transparent)]" />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {hero?.content.eyebrow || "Our mission"}
        </p>
        <h1 className="mt-4 max-w-4xl text-4xl font-extrabold leading-tight tracking-tight text-balance sm:text-5xl">
          {heading}
        </h1>
        <p className="mt-5 max-w-3xl text-lg leading-relaxed text-muted-foreground">{subheading}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href={hero?.content.primaryHref || "/#platform"}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-background hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {hero?.content.primaryLabel || "Explore the platform"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href={hero?.content.secondaryHref || "/contact"}
            className="inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {hero?.content.secondaryLabel || "Contact us"}
          </Link>
        </div>
      </header>

      {cards.length > 0 && (
        <section aria-labelledby="mission-values" className="space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Our principles</p>
            <h2 id="mission-values" className="text-2xl font-bold tracking-tight sm:text-3xl">{valuesHeading}</h2>
            {valuesDescription && (
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">{valuesDescription}</p>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {cards.map((card, index) => (
              <article key={card.title} className="rounded-2xl border border-border bg-card p-6 transition-colors hover:border-foreground/30">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-xs font-bold text-foreground" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-5 text-lg font-semibold leading-snug">{card.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{card.description}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="mission-clinical" className="grid gap-6 rounded-3xl border border-border bg-foreground p-6 text-background sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div>
          <h2 id="mission-clinical" className="text-xl font-bold sm:text-2xl">Technology does not replace care</h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed opacity-80">
            Medic1905 provides healthcare software, not medical care. Licensed professionals remain
            responsible for diagnosis, treatment and clinical decisions, and emergency situations must
            always go to local emergency services.
          </p>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href="/about" className="underline-offset-4 hover:underline">About Medic1905</Link>
          <Link href="/emergency" className="underline-offset-4 hover:underline">Emergency guides</Link>
          <Link href="/contact" className="underline-offset-4 hover:underline">Contact us</Link>
        </div>
      </section>
    </div>
  );
}
