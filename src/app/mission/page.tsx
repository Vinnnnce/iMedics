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
    <div className="mx-auto max-w-5xl space-y-14 px-4 py-12 md:px-0">
      <header className="space-y-5">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          {hero?.content.eyebrow || "Our mission"}
        </p>
        <h1 className="max-w-3xl text-3xl font-extrabold leading-tight tracking-tight text-balance sm:text-4xl">
          {heading}
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">{subheading}</p>
        <div className="flex flex-wrap gap-3">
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
        <section aria-labelledby="mission-values" className="space-y-5">
          <div className="space-y-2">
            <h2 id="mission-values" className="text-xl font-bold tracking-tight">{valuesHeading}</h2>
            {valuesDescription && (
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{valuesDescription}</p>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {cards.map((card, index) => (
              <article key={card.title} className="rounded-2xl border border-border bg-card p-5">
                <span className="text-xs font-semibold text-muted-foreground" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-2 text-base font-semibold leading-snug">{card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{card.description}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="mission-clinical" className="rounded-2xl border border-border bg-muted/40 p-6">
        <h2 id="mission-clinical" className="text-lg font-bold">Technology does not replace care</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Medic1905 provides healthcare software, not medical care. Licensed professionals remain
          responsible for diagnosis, treatment and clinical decisions, and emergency situations must
          always go to local emergency services.
        </p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href="/about" className="hover:underline">About Medic1905</Link>
          <Link href="/emergency" className="hover:underline">Emergency guides</Link>
          <Link href="/contact" className="hover:underline">Contact us</Link>
        </div>
      </section>
    </div>
  );
}
