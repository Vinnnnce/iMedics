import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Mail, MessageCircle } from "lucide-react";
import { ContactForm } from "@/components/support/contact-form";

export const metadata: Metadata = {
  title: "Contact Medic1905",
  description: "Ask a question, report a problem, or tell us about incorrect information or suspected unauthorised access.",
};

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:py-14 lg:px-8">
      <header className="mb-10 max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">We&apos;re here to help</p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">Contact us</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">Questions, problems, feedback, or a concern about a record or your account. We acknowledge every message with a reference number.</p>
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start">
        <aside className="space-y-5">
          <section aria-labelledby="urgent" className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-sm">
            <h2 id="urgent" className="font-semibold text-foreground">Medical emergency?</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">Contact your local emergency services immediately. This form is not monitored for emergencies. See the <Link href="/emergency/cpr" className="font-medium text-foreground underline underline-offset-4">emergency guidance</Link>.</p>
          </section>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <Link href="/help" className="group flex items-start gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/30">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true"><MessageCircle className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold">Help centre <ArrowUpRight aria-hidden="true" className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">Browse answers before sending a message.</span>
              </span>
            </Link>
            <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true"><Mail className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="font-semibold">A clear reference</span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">We&apos;ll provide a reference number after your message is received.</span>
              </span>
            </div>
          </div>
        </aside>
        <section aria-label="Send a message" className="rounded-3xl border border-border bg-card p-5 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold tracking-tight">Send us a message</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Please leave out diagnoses, test results and other health details.</p>
          </div>
          <ContactForm initialType={type} />
        </section>
      </div>
    </div>
  );
}
