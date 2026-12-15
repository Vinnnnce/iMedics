import type { Metadata } from "next";
import Link from "next/link";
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
    <Card className={plan.recommended ? "border-primary" : "border-border"}>
      <CardContent className="space-y-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-semibold">{plan.name}</h3>
          {plan.promoLabel && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">{plan.promoLabel}</span>}
        </div>
        {plan.description && <p className="text-xs text-muted-foreground">{plan.description}</p>}
        <p className="text-2xl font-bold">{formatMoney(String(plan.monthlyPrice), plan.currency)}<span className="ml-1 text-xs font-normal text-muted-foreground">{INTERVAL_LABEL[plan.billingInterval] ?? "per month"}</span></p>
        {plan.annualPrice ? <p className="text-xs text-muted-foreground">{formatMoney(String(plan.annualPrice), plan.currency)} billed annually</p> : null}
        {plan.trialDays > 0 && <p className="text-xs text-emerald-700">{plan.trialDays}-day free trial</p>}
        <ul className="space-y-1 text-xs text-muted-foreground">
          {plan.featureList.map((f) => <li key={f}>· {f}</li>)}
        </ul>
        <p className="text-[10px] text-muted-foreground">Price version {plan.version}{plan.effectiveFrom ? ` · effective ${plan.effectiveFrom.toLocaleDateString("en-GB")}` : ""}</p>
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
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-0">
      <h1 className="mb-2 text-2xl font-bold tracking-tight">Pricing</h1>
      <p className="mb-6 text-xs text-muted-foreground">Published plans for doctors and healthcare facilities. Patient accounts stay free.</p>

      {facilityPlans.length > 0 && (
        <section className="mb-8 space-y-3">
          <h2 className="text-lg font-semibold">For hospitals, laboratories and diagnostic centres</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {facilityPlans.map((p) => <PlanCard key={p.id} plan={p} />)}
          </div>
        </section>
      )}

      {doctorPlans.length > 0 && (
        <section className="mb-8 space-y-3">
          <h2 className="text-lg font-semibold">For doctors</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {doctorPlans.map((p) => <PlanCard key={p.id} plan={p} />)}
          </div>
        </section>
      )}

      {plans.length === 0 && (
        <Card className="border-border bg-card">
          <CardContent className="p-5 text-sm text-muted-foreground">
            Subscription prices are published by the platform administrator. Current prices are shared during onboarding —
            contact the team and we will send the active price list.
          </CardContent>
        </Card>
      )}

      <Card className="mt-8 border-border bg-card">
        <CardContent className="space-y-3 p-5 text-sm leading-relaxed text-muted-foreground">
          <p><span className="font-semibold text-foreground">Patients</span> join free. Consultations are priced by each doctor, and hospital, laboratory and imaging services are priced by each facility, with the fee shown before you book.</p>
          <p><span className="font-semibold text-foreground">Doctors and facilities</span> choose a subscription plan. Published prices take effect from the date shown on the plan; an existing subscription keeps the price version it was sold under until it is explicitly migrated at renewal.</p>
          <p>Questions about a plan? <Link href="/contact" className="underline">Contact the team</Link>.</p>
        </CardContent>
      </Card>
    </div>
  );
}
