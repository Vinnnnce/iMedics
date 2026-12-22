import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";
import { Card, CardContent } from "@/components/ui/card";
import { ModuleSwitches } from "@/components/superadmin/module-switches";
import { requirePageRole } from "@/lib/guards";
import { requireSectionPage } from "@/lib/superadmin/access";
import { globalSwitchKey, MODULES, policyRulesSchema, SERVICE_TYPES } from "@/lib/platform/policy";
import { latestPolicies } from "@/lib/superadmin/policy-view";

export const dynamic = "force-dynamic";

export default async function ModuleControlPage() {
  const user = await requirePageRole("ADMIN");
  const access = await requireSectionPage(user, "MODULES");
  const policies = await latestPolicies("FEATURE");
  const switches = [...new Set<string>([...SERVICE_TYPES, ...MODULES])].map((resource) => {
    const policy = policies.find((p) => p.key === globalSwitchKey(resource));
    const rules = policy ? policyRulesSchema.safeParse(policy.rules) : null;
    const valid = !policy || (policy.resource === resource && rules?.success && JSON.stringify(rules.data) === JSON.stringify(policyRulesSchema.parse({})));
    return {
      resource,
      mode: valid ? policy?.mode ?? "ENABLED" : "REVIEW_REQUIRED",
      revision: policy?.revision ?? 0,
      otherPolicies: policies.filter((p) => p.key !== globalSwitchKey(resource) && (p.resource === resource || p.resource === "*")).length,
    };
  });

  return <>
    <PageHeader title="Module & Feature Control" description="Manage global switches and scoped service policies" />
    <Card className="beeline-card"><CardContent className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Global switches control covered workflows. Advanced policies can add restrictions by account, role, facility, country, plan and schedule.</p>
        <Link href="/admin/control" className="inline-flex items-center gap-1 rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background">Open master control <ArrowRight className="size-3.5" /></Link>
      </div>
      <ModuleSwitches initialSwitches={switches} canManage={access.superAdmin} />
      <p className="text-xs text-muted-foreground">Switches do not override other policies, confidentiality or clinical permissions. Turning off preserves read, download and print access to existing records. Laboratory and pharmacy each share one service/module switch.</p>
    </CardContent></Card>
  </>;
}
