import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronDown, LifeBuoy } from "lucide-react";
import { FAQS } from "@/lib/faqs";

export const metadata: Metadata = {
  title: "Help centre · Medic1905",
  description: "Answers for patients, doctors, hospitals, laboratories, diagnostic centres and pharmacies.",
};

const SECTIONS = [
  { id: "general", title: "Getting started", items: FAQS.GENERAL },
  { id: "patients", title: "Patients", items: FAQS.PATIENT },
  { id: "doctors", title: "Doctors", items: FAQS.DOCTOR },
  { id: "hospitals", title: "Hospitals", items: FAQS.HOSPITAL },
  { id: "laboratories", title: "Laboratories", items: FAQS.LABORATORY },
  { id: "diagnostics", title: "Diagnostic centres", items: FAQS.DIAGNOSTIC_CENTRE },
  { id: "pharmacies", title: "Pharmacies", items: FAQS.PHARMACY },
].filter((s) => s.items.length > 0);

export default function HelpPage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-12 px-4 py-10 sm:py-14 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-3xl border border-border bg-card px-6 py-9 sm:px-10 sm:py-12">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_70%_at_100%_0%,rgba(16,185,129,0.1),transparent)]" />
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent" aria-hidden="true"><LifeBuoy className="h-5 w-5" /></span>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Medic1905 support</p>
        <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">Help centre</h1>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted-foreground">
          Find an answer, or <Link href="/contact" className="font-semibold text-foreground underline underline-offset-4">contact support</Link>.
          To report incorrect information in a record or suspected unauthorised access, use{" "}
          <Link href="/contact?type=DATA_CORRECTION" className="font-semibold text-foreground underline underline-offset-4">Report a problem</Link> while signed in.
        </p>
        <nav aria-label="Help topics" className="mt-7 flex flex-wrap gap-2">
          {SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`} className="inline-flex min-h-10 items-center rounded-full border border-border bg-background/80 px-4 text-sm font-medium transition-colors hover:bg-accent">{s.title}</a>)}
        </nav>
      </header>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-10">
          {SECTIONS.map((section) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-24 space-y-4">
              <div className="flex items-end justify-between gap-3">
                <h2 id={`${section.id}-title`} className="text-xl font-bold tracking-tight sm:text-2xl">{section.title}</h2>
                <span className="text-xs text-muted-foreground">{section.items.length} {section.items.length === 1 ? "answer" : "answers"}</span>
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {section.items.map((item) => (
                  <details key={item.question} className="group px-5 py-4">
                    <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                      {item.question}
                      <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="max-w-3xl pb-1 pt-3 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
        <aside className="h-fit rounded-2xl border border-border bg-muted/40 p-5 lg:sticky lg:top-24">
          <h2 className="font-semibold">Still need a hand?</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Tell us what you need and our support team will get back to you.</p>
          <Link href="/contact" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-opacity hover:opacity-85">
            Contact support <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
          <p className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">Medic1905 does not provide emergency care. In an emergency, contact your local emergency services.</p>
        </aside>
      </div>
    </div>
  );
}
