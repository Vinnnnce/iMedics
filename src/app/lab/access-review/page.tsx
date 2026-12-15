import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { requireHisPage } from "@/lib/his/page";
import { formatDate } from "@/lib/format";
import { effectivePermissions } from "@/lib/facility-auth";
import { FACILITY_PERMISSIONS, FACILITY_PERMISSION_LABEL, FACILITY_ROLE_LABEL } from "@/lib/facility-staff";
import { FLAG_LABEL, reviewFlags } from "@/lib/access-review";
import { PermissionSimulator } from "@/components/lab/permission-simulator";

export default async function AccessReviewPage() {
  const { facility } = await requireHisPage("MANAGE_STAFF", ["HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"]);
  const now = new Date();
  const rows = await prisma.facilityStaff.findMany({
    where: { facilityId: facility.id }, orderBy: { createdAt: "asc" }, take: 500,
    select: { id: true, status: true, facilityRole: true, accessLevel: true, permissionOverrides: true, lastLoginAt: true, accessExpiresAt: true, inviteExpiresAt: true, createdAt: true, email: true, fullName: true },
  });
  const staff = rows.map((r) => ({ r, flags: reviewFlags(r, now), name: r.fullName }));
  const flagged = staff.filter((s) => s.flags.some((f) => f !== "SENSITIVE_ACCESS")).length;

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Access review</h1>
        <p className="mt-1 text-sm text-muted-foreground">Who can do what at this facility, and who deserves a second look. {flagged} of {staff.length} need attention.</p>
      </div>

      <Card className="beeline-card"><CardContent className="space-y-3 p-4">
        <h2 className="text-lg font-semibold">Can this person do this?</h2>
        <PermissionSimulator
          staff={staff.map((s) => ({ id: s.r.id, label: `${s.name} (${FACILITY_ROLE_LABEL[s.r.facilityRole]})` }))}
          permissions={FACILITY_PERMISSIONS.map((p) => ({ value: p, label: FACILITY_PERMISSION_LABEL[p] }))}
        />
      </CardContent></Card>

      <section className="space-y-2" aria-labelledby="people-h">
        <h2 id="people-h" className="text-lg font-semibold">People</h2>
        {staff.map(({ r, flags, name }) => (
          <Card key={r.id} className="beeline-card"><CardContent className="space-y-1 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{name} <span className="font-normal text-muted-foreground">· {FACILITY_ROLE_LABEL[r.facilityRole]}</span></p>
              <Badge variant="outline" className="rounded-lg">{r.status}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {effectivePermissions(r).length} permissions · access {r.accessLevel.toLowerCase().replace("_", " ")} · last sign-in {r.lastLoginAt ? formatDate(r.lastLoginAt) : "never"}
              {r.accessExpiresAt ? ` · access ends ${formatDate(r.accessExpiresAt)}` : ""}
            </p>
            {flags.length > 0 && <ul className="flex flex-wrap gap-1 pt-1">{flags.map((f) => <li key={f}><Badge variant="outline" className="rounded-lg text-[10px]">{FLAG_LABEL[f]}</Badge></li>)}</ul>}
          </CardContent></Card>
        ))}
      </section>
    </div>
  );
}
