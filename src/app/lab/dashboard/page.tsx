import Link from "next/link";
import {
  AlertCircle, BedDouble, Bell, Activity, Users,
  Wallet, ClipboardList, Settings, Award, TrendingUp, CheckCircle2, type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/prisma";
import { requireFacilityPortalPage } from "@/lib/guards";
import type { FacilityStaffStatus, AccountType } from "@prisma/client";
import { clinicInstant, clinicToday } from "@/lib/clinic-time";
import { resolveFacilityForPortalUser, resolveFacilityPermissions } from "@/lib/facility-auth";
import { ProfileCompletenessCard } from "@/components/shared/profile-completeness-card";
import { facilityCompleteness } from "@/lib/profile-completeness";
import { SuggestionsCard } from "@/components/shared/suggestions-card";
import { facilitySuggestions } from "@/lib/suggestions";
import { OperationsOverview } from "@/components/facility/operations-overview";

/** Credentials expiring within 90 days (or already expired) for the facility. */
async function credentialAlertCount(facilityId: string): Promise<number> {
  const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  return prisma.staffCredential.count({ where: { staff: { facilityId }, expiryDate: { lte: in90Days } } });
}

async function facilityKindOf(profile: { id: string; kind: string | null; userId: string }) {
  if (profile.kind) return profile.kind;
  const owner = await prisma.user.findUnique({ where: { id: profile.userId }, select: { accountType: true } });
  const at = owner?.accountType;
  return at === "HOSPITAL" || at === "LABORATORY" || at === "DIAGNOSTIC_CENTRE" || at === "PHARMACY" ? at : null;
}

async function recentDischargeCount(facilityId: string): Promise<number> {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  return prisma.admission.count({
    where: { facilityId, status: "DISCHARGED", dischargeDate: { gte: sevenDaysAgo } },
  });
}

async function registeredPatientCount(facilityId: string): Promise<number> {
  return prisma.patient.count({
    where: { deletedAt: null, encounters: { some: { facilityId } } },
  });
}

async function newPatientCount(facilityId: string): Promise<number> {
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recent = await prisma.encounter.findMany({
    where: { facilityId, registeredAt: { gte: monthAgo } },
    select: { patientId: true },
    distinct: ["patientId"],
  });
  if (recent.length === 0) return 0;
  return prisma.patient.count({
    where: {
      id: { in: recent.map((e) => e.patientId) },
      deletedAt: null,
      encounters: { none: { facilityId, registeredAt: { lt: monthAgo } } },
    },
  });
}

async function staffCounts(facilityId: string) {
  const activeStatuses: FacilityStaffStatus[] = ["ACTIVE", "ON_LEAVE"];
  const active = { facilityId, status: { in: activeStatuses } };
  const [doctors, nurses, total, suspended, terminated] = await Promise.all([
    prisma.facilityStaff.count({ where: { ...active, facilityRole: { in: ["DOCTOR", "RADIOLOGIST"] } } }),
    prisma.facilityStaff.count({ where: { ...active, facilityRole: "NURSE" } }),
    prisma.facilityStaff.count({ where: active }),
    prisma.facilityStaff.count({ where: { facilityId, status: "SUSPENDED" } }),
    prisma.facilityStaff.count({ where: { facilityId, status: "TERMINATED" } }),
  ]);
  return { doctors, nurses, total, suspended, terminated };
}

async function outstandingPayments(profile: { id: string; userId: string }) {
  const where = {
    status: "PENDING" as const,
    facilityBookingId: { not: null },
    payeeId: profile.userId,
  };
  const [count, sum] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.aggregate({ where, _sum: { amount: true } }),
  ]);
  return { count, amount: sum._sum.amount ?? 0 };
}

async function departmentActivity(facilityId: string) {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const groups = await prisma.encounter.groupBy({
    by: ["department"],
    where: { facilityId, registeredAt: { gte: weekAgo } },
    _count: true,
  });
  return groups
    .map((g) => ({ name: g.department ?? "Unassigned", count: g._count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
}

function MetricCard({ label, value, icon: Icon }: { label: string; value: number; icon: LucideIcon }) {
  return (
    <Card className="beeline-card rounded-xl border-border/80 shadow-none">
      <CardContent className="flex items-center justify-between gap-4 p-4">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
        </div>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </span>
      </CardContent>
    </Card>
  );
}

export default async function FacilityDashboardPage() {
  const user = await requireFacilityPortalPage();
  const profile = await resolveFacilityForPortalUser(user);
  if (!profile) return null;

  const today = clinicToday();
  const kind = await facilityKindOf(profile);
  const facilityId = profile.id;
  const { permissions } = await resolveFacilityPermissions(user, facilityId);
  const operationsKind = kind === "HOSPITAL" || kind === "LABORATORY" || kind === "DIAGNOSTIC_CENTRE" || kind === "PHARMACY" ? kind : null;

  const [
    newOrders, inProgress, submittedToday, referralInbox, credentialAlerts, activeServices,
    totalPatients, newPatients, staffData, outstanding, departments,
    inpatients, criticalAlerts, recentDischarges, openEncounters,
  ] = await Promise.all([
    kind === "LABORATORY" && permissions.includes("PROCESS_ORDERS") ? prisma.labOrder.count({ where: { OR: [{ performingFacilityId: facilityId, status: "ORDERED" }, { performingFacilityId: null, status: "ORDERED" }] } }) : Promise.resolve(0),
    kind === "LABORATORY" && permissions.includes("PROCESS_ORDERS") ? prisma.labOrder.count({ where: { performingFacilityId: facilityId, status: "IN_PROGRESS" } }) : Promise.resolve(0),
    prisma.labResult.count({ where: { uploadedById: user.id, createdAt: { gte: clinicInstant(today, 0), lt: clinicInstant(today, 24 * 60) } } }),
    prisma.facilityReferral.count({ where: { facilityId: profile.id, status: "PENDING" } }),
    credentialAlertCount(profile.id),
    prisma.facilityService.count({ where: { facilityId: profile.id, isActive: true } }),
    registeredPatientCount(facilityId),
    newPatientCount(facilityId),
    staffCounts(facilityId),
    outstandingPayments(profile),
    kind === "HOSPITAL" ? departmentActivity(facilityId) : Promise.resolve([]),
    prisma.admission.count({ where: { facilityId, status: "ACTIVE" } }),
    prisma.criticalResultAlert.count({ where: { orderingFacilityId: facilityId, status: { in: ["SENT", "ESCALATED"] } } }),
    recentDischargeCount(facilityId),
    kind === "HOSPITAL" ? prisma.encounter.count({ where: { facilityId, closedAt: null } }) : Promise.resolve(0),
  ]);

  const completeness = facilityCompleteness({
    logoUrl: profile.logoUrl,
    about: profile.about,
    operatingHours: profile.operatingHours,
    addressLine: profile.addressLine,
    city: profile.city,
    serviceCount: activeServices,
    isPublished: profile.isPublished,
  });

  const suggestionItems = facilitySuggestions({
    accountType: kind as AccountType | null | undefined,
    referralInbox,
    credentialAlerts,
    activeServices,
  });

  const operationsMetrics = [
    { label: "New orders", value: newOrders, icon: ClipboardList },
    { label: "In progress", value: inProgress, icon: Activity },
    { label: "Submitted today", value: submittedToday, icon: CheckCircle2 },
    { label: "Active services", value: activeServices, icon: TrendingUp },
    { label: "Pending payments", value: outstanding.count, icon: Wallet },
  ];
  const organizationMetrics = [
    { label: "Total patients", value: totalPatients, icon: Users },
    { label: "New patients · 30 days", value: newPatients, icon: Users },
    { label: "Total staff", value: staffData.total, icon: Users },
    { label: "Doctors", value: staffData.doctors, icon: Users },
    { label: "Nurses", value: staffData.nurses, icon: Users },
    { label: "Suspended staff", value: staffData.suspended, icon: AlertCircle },
  ];
  const hospitalMetrics = [
    { label: "Current inpatients", value: inpatients, icon: BedDouble },
    { label: "Critical alerts", value: criticalAlerts, icon: Bell },
    { label: "Recent discharges", value: recentDischarges, icon: CheckCircle2 },
    { label: "Open encounters", value: openEncounters, icon: Activity },
  ];

  // Critical alerts
  const criticalItems = [];
  if (credentialAlerts > 0) criticalItems.push({ type: "credential", count: credentialAlerts, label: "Staff credentials expiring" });
  if (criticalAlerts > 0) criticalItems.push({ type: "critical", count: criticalAlerts, label: "Critical lab alerts" });
  if (referralInbox > 0) criticalItems.push({ type: "referral", count: referralInbox, label: "Pending referrals" });
  if (staffData.suspended > 0) criticalItems.push({ type: "staff", count: staffData.suspended, label: "Suspended staff members" });

  return (
    <>
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:py-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Facility workspace <span aria-hidden="true">/</span> Overview</p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">{profile.laboratoryName || "Facility overview"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {kind === "HOSPITAL" ? "Hospital Operations" : kind === "LABORATORY" ? "Laboratory Management" : kind === "DIAGNOSTIC_CENTRE" ? "Diagnostic Center" : kind === "PHARMACY" ? "Pharmacy Management" : "Facility Management"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {profile.verificationStatus === "VERIFIED" && (
              <Badge className="bg-green-100 text-green-800 rounded-lg">
                <CheckCircle2 className="h-3 w-3 mr-1" /> Verified
              </Badge>
            )}
            {credentialAlerts > 0 && (
              <Badge variant="destructive" className="rounded-lg">
                <AlertCircle className="h-3 w-3 mr-1" /> {credentialAlerts} Credentials expiring
              </Badge>
            )}
            <Link href="/lab/organization" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Settings className="h-4 w-4 mr-2" /> Settings
            </Link>
          </div>
        </div>

        {operationsKind && <OperationsOverview facilityId={facilityId} kind={operationsKind} permissions={permissions} />}

        <details className="space-y-5">
          <summary className="cursor-pointer text-sm font-semibold">More facility details</summary>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <ProfileCompletenessCard completeness={completeness} title="Complete your public profile" />
          <SuggestionsCard items={suggestionItems} />
        </div>

        {/* Critical Alerts */}
        {criticalItems.length > 0 && (
          <Card className="rounded-xl border-destructive/30 bg-destructive/5 shadow-none">
            <CardContent className="p-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-semibold text-foreground">Pending Actions ({criticalItems.length})</p>
                  <div className="space-y-1 mt-2">
                    {criticalItems.map((item, i) => (
                      <p key={i} className="text-sm text-foreground">
                        • {item.count} {item.label}
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Primary Operations KPIs */}
        {kind === "LABORATORY" && permissions.includes("PROCESS_ORDERS") && <div>
          <h2 className="mb-3 text-base font-semibold">Operations at a glance</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {operationsMetrics.map((metric) => <MetricCard key={metric.label} {...metric} />)}
          </div>
        </div>}

        {/* Organization Overview */}
        <div>
          <h2 className="mb-3 text-base font-semibold">Organization overview</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {organizationMetrics.map((metric) => <MetricCard key={metric.label} {...metric} />)}
          </div>
        </div>

        {/* Hospital-Specific Operations */}
        {kind === "HOSPITAL" && (
          <>
            <div>
              <h2 className="mb-3 text-base font-semibold">Hospital operations</h2>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {hospitalMetrics.map((metric) => <MetricCard key={metric.label} {...metric} />)}
              </div>
            </div>

            {/* Department Activity */}
            <Card className="beeline-card rounded-xl border-border/80 shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Department activity · last 7 days</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {departments.length === 0 && <p className="text-sm text-muted-foreground">No department activity in the last 7 days.</p>}
                {departments.map((d) => (
                  <div key={d.name} className="flex items-center justify-between border-b p-2 last:border-0">
                    <p className="font-medium">{d.name}</p>
                    <Badge variant="outline">{d.count} encounters</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </>
        )}

        {/* Quick Access Links */}
        <div>
          <h2 className="mb-3 text-base font-semibold">Quick access</h2>
          <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 md:grid-cols-4">
            <Link href="/lab/staff-management" className={buttonVariants({ variant: "outline", className: "w-full justify-start" })}>
                <Users className="h-4 w-4 mr-2" />
                Staff
            </Link>
            <Link href="/lab/orders" className={buttonVariants({ variant: "outline", className: "w-full justify-start" })}>
                <ClipboardList className="h-4 w-4 mr-2" />
                Orders
            </Link>
            <Link href="/lab/admissions" className={buttonVariants({ variant: "outline", className: "w-full justify-start" })}>
                <BedDouble className="h-4 w-4 mr-2" />
                Admissions
            </Link>
            <Link href="/lab/services" className={buttonVariants({ variant: "outline", className: "w-full justify-start" })}>
                <Award className="h-4 w-4 mr-2" />
                Services
            </Link>
          </div>
        </div>
        </details>
      </div>
    </>
  );
}
