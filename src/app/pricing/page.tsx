import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = {
  title: "Pricing — Medic1905",
  description:
    "Published doctor and facility subscription plans, versioned by the platform administrator, plus how patient charges work.",
};

export const dynamic = "force-dynamic";

const INTERVAL_LABEL: Record<string, string> = { MONTHLY: "per month", ANNUAL: "per year", BOTH: "monthly or annual" };

function PlanCard({ plan }: { plan: { name: string; description: string | null; monthlyPrice: unknown; annualPrice: unknown; currency: string; trialDays: number; billingInterval: string; featureList: string[]; recommended: boolean; promoLabel: string | null; version: number; effectiveFrom: Date | null } }) {
  return (
    <Card className={`relative h-full overflow-hidden rounded-2xl bg-card transition-shadow hover:shadow-md ${plan.recommended ? "border-primary shadow-sm ring-1 ring-primary/20" : "border-border"}`}>
      {plan.recommended && <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-primary" />}
      <CardContent className="flex h-full flex-col space-y-4 p-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            {plan.recommended && <p className="mb-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-primary"><Sparkles aria-hidden="true" className="h-3 w-3" /> Recommended</p>}
            <h3 className="text-lg font-bold tracking-tight">{plan.name}</h3>
          </div>
          {plan.promoLabel && <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary">{plan.promoLabel}</span>}
        </div>
        {plan.description && <p className="text-sm leading-relaxed text-muted-foreground">{plan.description}</p>}
        <div className="border-y border-border py-4">
          <p className="text-3xl font-extrabold tracking-tight">{formatMoney(String(plan.monthlyPrice), plan.currency)}<span className="ml-1 text-xs font-medium text-muted-foreground">{INTERVAL_LABEL[plan.billingInterval] ?? "per month"}</span></p>
          {plan.annualPrice ? <p className="mt-1 text-xs text-muted-foreground">{formatMoney(String(plan.annualPrice), plan.currency)} billed annually</p> : null}
          {plan.trialDays > 0 && <p className="mt-2 text-sm font-medium text-emerald-700">{plan.trialDays}-day free trial</p>}
        </div>
        <ul className="flex-1 space-y-2 text-sm text-muted-foreground">
          {plan.featureList.map((f) => <li key={f} className="flex items-start gap-2"><Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{f}</span></li>)}
        </ul>
        <p className="pt-2 text-[11px] text-muted-foreground">Price version {plan.version}{plan.effectiveFrom ? ` · effective ${plan.effectiveFrom.toLocaleDateString("en-GB")}` : ""}</p>
      </CardContent>
    </Card>
  );
}

export default async function PricingPage() {
  const plans = await prisma.subscriptionPlan.findMany({
    where: { status: "PUBLISHED", active: true },
    orderBy: [{ sortOrder: "asc" }, { monthlyPrice: "asc" }],
    select: {
      id: true, name: true, audience: true, description: true, monthlyPrice: true, annualPrice: true,
      currency: true, trialDays: true, billingInterval: true, featureList: true, recommended: true,
      promoLabel: true, version: true, effectiveFrom: true,
    },
  });
  const doctorPlans = plans.filter((p) => p.audience === "DOCTOR");
  const facilityPlans = plans.filter((p) => p.audience === "FACILITY");

  return (
    <div className="mx-auto w-full max-w-7xl space-y-10 px-4 py-10 sm:py-14 lg:px-8">
      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Straightforward plans</p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">Pricing</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">Published plans for doctors and healthcare facilities. Patient accounts stay free.</p>
      </header>

      {facilityPlans.length > 0 && (
        <section aria-labelledby="facility-pricing" className="space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Healthcare organisations</p>
            <h2 id="facility-pricing" className="mt-2 text-2xl font-bold tracking-tight">For hospitals, laboratories and diagnostic centres</h2>
          </div>
          <div className="grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {facilityPlans.map((p) => <PlanCard key={p.id} plan={p} />)}
          </div>
        </section>
      )}

      {doctorPlans.length > 0 && (
        <section aria-labelledby="doctor-pricing" className="space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Independent practice</p>
            <h2 id="doctor-pricing" className="mt-2 text-2xl font-bold tracking-tight">For doctors</h2>
          </div>
          <div className="grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {doctorPlans.map((p) => <PlanCard key={p.id} plan={p} />)}
          </div>
        </section>
      )}

      {plans.length === 0 && (
        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-6 text-sm leading-relaxed text-muted-foreground sm:p-8">
            <p className="font-semibold text-foreground">Plans are being prepared</p>
            <p className="mt-2">Subscription prices are published by the platform administrator. Current prices are shared during onboarding — contact the team and we will send the active price list.</p>
            <Link href="/contact" className="mt-4 inline-flex min-h-10 items-center gap-2 font-semibold text-foreground underline-offset-4 hover:underline">
              Contact the team <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>
      )}

      <Card className="rounded-3xl border-border bg-muted/40">
        <CardContent className="grid gap-5 p-6 text-sm leading-relaxed text-muted-foreground sm:p-8 md:grid-cols-2">
          <div>
            <p className="font-semibold text-foreground">For patients</p>
            <p className="mt-2">Patients join free. Consultations are priced by each doctor, and hospital, laboratory and imaging services are priced by each facility, with the fee shown before you book.</p>
          </div>
          <div>
            <p className="font-semibold text-foreground">For providers</p>
            <p className="mt-2">Doctors and facilities choose a subscription plan. Published prices take effect from the date shown on the plan; an existing subscription keeps the price version it was sold under until it is explicitly migrated at renewal.</p>
            <p className="mt-3">Questions about a plan? <Link href="/contact" className="font-medium text-foreground underline underline-offset-4">Contact the team</Link>.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
