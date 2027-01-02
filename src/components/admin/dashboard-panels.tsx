import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Prisma } from "@prisma/client";
import { BarChart, StatCard, ago } from "@/components/admin/ui";
import { LicenceTracker } from "@/components/admin/licence-tracker";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { PanelId } from "@/lib/admin/dashboards";
import { listApplications } from "@/lib/admin/applications";
import { describeAction } from "@/lib/admin/audit-labels";
import { getLicenceTracker } from "@/lib/admin/licences";
import { getOverview } from "@/lib/admin/overview";
import { callReport } from "@/lib/calls/report";
import { formatClinicDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { deliveryBacklog } from "@/lib/notifications/outbox";
import { prisma } from "@/lib/prisma";
import { measureDatabaseLatency } from "@/lib/superadmin/windows";
import type { AdminSection, AdminVerb } from "@/lib/superadmin/permissions";

/**
 * The building blocks of the staff dashboards. Each panel runs only its own queries, and only for
 * people allowed to see it (`panelsFor`). Panels show work and counts, never clinical details.
 */
export interface PanelContext {
  userId: string;
  sees: (section: AdminSection, verb?: AdminVerb) => boolean;
}

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
const human = (value: string) => value.toLowerCase().replaceAll("_", " ");
const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);
const warnIf = (count: number, tone: "warning" | "danger" = "warning") => (count > 0 ? tone : undefined);

function Panel({ title, link, children }: { title: string; link?: { href: string; label: string } | false; children: ReactNode }) {
  return (
    <section aria-label={title} className="@container space-y-3">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {link && <Link href={link.href} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">{link.label}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" /></Link>}
      </div>
      {children}
    </section>
  );
}

const Stats = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">{children}</div>;

interface Row { id: string; title: string; detail: string; href?: string; badge?: string; urgent?: boolean }

function WorkList({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  return (
    <Card className="beeline-card">
      <CardContent>
        <h3 className="text-sm font-medium">{title}</h3>
        {rows.length === 0 && <p className="pt-2 text-sm text-muted-foreground">{empty}</p>}
        <ul className="divide-y divide-border">
          {rows.map(({ id, title: name, detail, href, badge, urgent }) => {
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{detail}</span>
                </span>
                {badge && <Badge variant={urgent ? "destructive" : "secondary"} className="shrink-0 rounded-lg">{badge}</Badge>}
              </>
            );
            const layout = "flex min-h-14 items-center gap-3 py-2 text-sm";
            return <li key={id}>{href ? <Link href={href} className={`${layout} hover:bg-muted/40`}>{body}</Link> : <div className={layout}>{body}</div>}</li>;
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

async function today({ sees }: PanelContext) {
  const o = await getOverview();
  return (
    <Panel title="Today">
      <Stats>
        <StatCard label="Appointments today" value={o.appointments.today} hint={`${o.appointments.next7} in the next 7 days`} />
        <StatCard label="Awaiting doctor" value={o.appointments.awaitingDoctor} hint="Booked, not yet confirmed" />
        <StatCard label="Users" value={o.users.total.toLocaleString()} hint={`+${o.users.new7} this week`} href={sees("USERS") ? "/admin/users" : undefined} />
        <StatCard label="Restricted accounts" value={o.users.suspended + o.users.banned} hint={`${o.users.suspended} suspended, ${o.users.banned} banned`} href={sees("USERS") ? "/admin/users?status=SUSPENDED" : undefined} />
      </Stats>
    </Panel>
  );
}

async function verification() {
  const [{ rows, tabCounts }, decided, stale] = await Promise.all([
    listApplications({ status: "PENDING", page: 1 }),
    prisma.verificationReview.groupBy({ by: ["decision"], where: { createdAt: { gte: daysAgo(7) } }, _count: { _all: true } }),
    prisma.doctorProfile.count({ where: { verificationStatus: "PENDING", user: { deletedAt: null, createdAt: { lt: daysAgo(3) } } } }),
  ]);
  const count = (decision: string) => decided.find((d) => d.decision === decision)?._count._all ?? 0;
  return (
    <Panel title="Applications" link={{ href: "/admin/verifications", label: "Open review queue" }}>
      <Stats>
        <StatCard label="Awaiting review" value={tabCounts.PENDING} tone={warnIf(tabCounts.PENDING)} hint={rows[0] ? `Oldest registered ${ago(rows[0].submittedAt)}` : "Nothing waiting"} />
        <StatCard label="Doctors waiting over 3 days" value={stale} tone={warnIf(stale, "danger")} />
        <StatCard label="Approved this week" value={count("APPROVED")} />
        <StatCard label="Changes requested this week" value={count("REJECTED")} hint={`${tabCounts.REJECTED} still to resubmit`} />
      </Stats>
      <WorkList title="Review these first" empty="No applications are waiting." rows={rows.slice(0, 5).map((r) => ({
        id: r.id, href: `/admin/verifications/${r.id}`, title: r.name, badge: r.documents ? `${r.documents} document${r.documents === 1 ? "" : "s"}` : "No documents", urgent: !r.documents,
        detail: [r.headline ?? human(r.type), `registered ${ago(r.submittedAt)}`].join(" · "),
      }))} />
    </Panel>
  );
}

async function support({ userId }: PanelContext) {
  const open = { status: { in: ["OPEN", "IN_PROGRESS", "WAITING_ON_USER"] } } satisfies Prisma.SupportTicketWhereInput;
  const overdue = { ...open, firstResponseAt: null, slaDueAt: { lt: new Date() } } satisfies Prisma.SupportTicketWhereInput;
  const [total, late, unassigned, mine, next] = await Promise.all([
    prisma.supportTicket.count({ where: open }),
    prisma.supportTicket.count({ where: overdue }),
    prisma.supportTicket.count({ where: { ...open, assignedToId: null } }),
    prisma.supportTicket.count({ where: { ...open, assignedToId: userId } }),
    prisma.supportTicket.findMany({ where: { ...open, firstResponseAt: null }, orderBy: { slaDueAt: "asc" }, take: 5, select: { id: true, reference: true, subject: true, priority: true, slaDueAt: true } }),
  ]);
  const now = new Date();
  return (
    <Panel title="Support" link={{ href: "/admin/support", label: "Open tickets" }}>
      <Stats>
        <StatCard label="Open tickets" value={total} />
        <StatCard label="First reply overdue" value={late} tone={warnIf(late, "danger")} />
        <StatCard label="Unassigned" value={unassigned} tone={warnIf(unassigned)} />
        <StatCard label="Assigned to you" value={mine} />
      </Stats>
      <WorkList title="Reply to these next" empty="Every open ticket has had a first reply." rows={next.map((t) => ({
        id: t.id, href: "/admin/support", title: t.subject, badge: t.slaDueAt < now ? "Overdue" : human(t.priority), urgent: t.slaDueAt < now,
        detail: `${t.reference} · ${t.slaDueAt < now ? `was due ${ago(t.slaDueAt)}` : `reply due ${formatClinicDateTime(t.slaDueAt)}`}`,
      }))} />
    </Panel>
  );
}

async function calls() {
  const report = await callReport(30);
  return (
    <Panel title="Video calls, last 30 days" link={{ href: "/admin/calls", label: "Open call quality" }}>
      <Stats>
        <StatCard label="Calls scheduled" value={report.scheduled} hint={report.scheduled ? `${percent(report.completionRate)} completed` : undefined} />
        <StatCard label="Started on time" value={percent(report.joinSuccessRate)} />
        <StatCard label="Dropped" value={percent(report.dropRate)} hint="Of connected calls" />
        <StatCard label="Doctor never joined" value={report.needsReview.length} tone={warnIf(report.needsReview.length, "danger")} hint="Paid, needs a decision" />
      </Stats>
    </Panel>
  );
}

async function money({ sees }: PanelContext) {
  const undecided = { status: "PENDING" } satisfies Prisma.RefundWhereInput;
  const [collected, failed, refundCount, refunds, payouts, differences] = await Promise.all([
    prisma.payment.groupBy({ by: ["currency"], where: { status: { in: ["SUCCESSFUL", "REFUND_PENDING"] }, paidAt: { gte: daysAgo(30) } }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.payment.count({ where: { status: "FAILED", createdAt: { gte: daysAgo(7) } } }),
    prisma.refund.count({ where: undecided }),
    prisma.refund.findMany({ where: undecided, orderBy: { createdAt: "asc" }, take: 5, select: { id: true, amount: true, currency: true, createdAt: true, payment: { select: { description: true } } } }),
    prisma.providerSubaccount.count({ where: { status: "FAILED" } }),
    prisma.reconciliationDiscrepancy.count({ where: { resolvedAt: null } }),
  ]);
  const payments = collected.reduce((sum, c) => sum + c._count._all, 0);
  return (
    <Panel title="Money" link={{ href: "/admin/payments", label: "Open payments" }}>
      <Stats>
        <StatCard label="Collected, last 30 days" value={collected.map((c) => formatMoney(Number(c._sum.amount ?? 0), c.currency)).join(" · ") || "—"} hint={`${payments} payment${payments === 1 ? "" : "s"}`} />
        <StatCard label="Failed payments this week" value={failed} tone={warnIf(failed)} href="/admin/payments?status=FAILED" />
        <StatCard label="Payout setups failing" value={payouts} tone={warnIf(payouts, "danger")} href={sees("DOCTORS") ? "/admin/providers" : undefined} />
        <StatCard label="Unmatched with the gateway" value={differences} tone={warnIf(differences)} href={sees("PAYMENTS", "MANAGE") ? "/admin/reconciliation" : undefined} />
      </Stats>
      <WorkList title={`Refunds waiting for a decision (${refundCount})`} empty="No refund is waiting." rows={refunds.map((r) => ({
        id: r.id, href: sees("PAYMENTS", "APPROVE") ? "/admin/refunds" : undefined, title: formatMoney(Number(r.amount), r.currency), detail: `${r.payment.description} · requested ${ago(r.createdAt)}`,
      }))} />
    </Panel>
  );
}

async function quality({ sees }: PanelContext) {
  const recent = { createdAt: { gte: daysAgo(30) }, moderationStatus: { not: "REJECTED" } } satisfies Prisma.DoctorReviewWhereInput;
  const low = { ...recent, rating: { lte: 2 } } satisfies Prisma.DoctorReviewWhereInput;
  const [rating, lowCount, lowest, pending, reports] = await Promise.all([
    prisma.doctorReview.aggregate({ where: recent, _avg: { rating: true }, _count: { _all: true } }),
    prisma.doctorReview.count({ where: low }),
    // Comments can mention health, so only the score is shown here.
    prisma.doctorReview.findMany({ where: low, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, rating: true, createdAt: true, doctor: { select: { id: true, user: { select: { name: true } } } } } }),
    prisma.doctorReview.count({ where: { moderationStatus: "PENDING" } }),
    prisma.profileReport.count({ where: { status: "OPEN" } }),
  ]);
  return (
    <Panel title="Doctor quality" link={sees("DOCTORS", "EDIT") && { href: "/admin/profile-reports", label: "Open profile reports" }}>
      <Stats>
        <StatCard label="Average rating, 30 days" value={rating._avg.rating?.toFixed(1) ?? "—"} hint={`${rating._count._all} review${rating._count._all === 1 ? "" : "s"}`} />
        <StatCard label="Ratings of 1 or 2" value={lowCount} tone={warnIf(lowCount)} hint="Last 30 days" />
        <StatCard label="Reviews to moderate" value={pending} tone={warnIf(pending)} />
        <StatCard label="Open profile reports" value={reports} tone={warnIf(reports, "danger")} href={sees("DOCTORS", "EDIT") ? "/admin/profile-reports" : undefined} />
      </Stats>
      <WorkList title="Latest low ratings" empty="No low ratings in the last 30 days." rows={lowest.map((r) => ({
        id: r.id, href: `/doctors/${r.doctor.id}`, title: r.doctor.user.name, detail: ago(r.createdAt), badge: `${r.rating} of 5`, urgent: r.rating === 1,
      }))} />
    </Panel>
  );
}

async function licences({ sees }: PanelContext) {
  return <LicenceTracker {...await getLicenceTracker()} linkAccounts={sees("USERS")} />;
}

async function onboarding({ sees }: PanelContext) {
  const verified = { verificationStatus: "VERIFIED", user: { deletedAt: null, status: "ACTIVE" } } satisfies Prisma.DoctorProfileWhereInput;
  const noHours = { ...verified, schedule: { none: { isActive: true } } } satisfies Prisma.DoctorProfileWhereInput;
  const [joined, waiting, withoutHours, withoutFee, next] = await Promise.all([
    prisma.doctorProfile.count({ where: { createdAt: { gte: daysAgo(30) }, user: { deletedAt: null } } }),
    prisma.doctorProfile.count({ where: { verificationStatus: "REJECTED", user: { deletedAt: null } } }),
    prisma.doctorProfile.count({ where: noHours }),
    prisma.doctorProfile.count({ where: { ...verified, consultationFee: null } }),
    prisma.doctorProfile.findMany({ where: { OR: [noHours, { ...verified, consultationFee: null }] }, orderBy: { verifiedAt: { sort: "desc", nulls: "last" } }, take: 8, select: { userId: true, specialty: true, consultationFee: true, user: { select: { name: true } }, _count: { select: { schedule: { where: { isActive: true } } } } } }),
  ]);
  return (
    <Panel title="Doctor onboarding" link={{ href: "/admin/providers", label: "Open providers" }}>
      <Stats>
        <StatCard label="Doctors joined, 30 days" value={joined} />
        <StatCard label="Asked to fix their application" value={waiting} tone={warnIf(waiting)} />
        <StatCard label="Verified without working hours" value={withoutHours} tone={warnIf(withoutHours)} hint="Patients cannot book them" />
        <StatCard label="Verified without a fee" value={withoutFee} tone={warnIf(withoutFee)} />
      </Stats>
      <WorkList title="Help these doctors finish" empty="Every verified doctor is set up." rows={next.map((d) => ({
        id: d.userId, href: sees("USERS") ? `/admin/users/${d.userId}` : undefined, title: d.user.name,
        detail: [d.specialty, `missing ${[!d._count.schedule && "working hours", d.consultationFee === null && "consultation fee"].filter(Boolean).join(" and ")}`].filter(Boolean).join(" · "),
      }))} />
    </Panel>
  );
}

async function approvals({ userId }: PanelContext) {
  const pending = { status: "PENDING" } satisfies Prisma.ApprovalRequestWhereInput;
  const [count, rows] = await Promise.all([
    prisma.approvalRequest.count({ where: pending }),
    prisma.approvalRequest.findMany({ where: pending, orderBy: { createdAt: "asc" }, take: 5, select: { id: true, createdAt: true, requesterId: true, requester: { select: { name: true } }, workflow: { select: { name: true } } } }),
  ]);
  return (
    <Panel title="Approvals" link={{ href: "/super-admin/approvals", label: "Open approvals" }}>
      <WorkList title={`Waiting for a decision (${count})`} empty="Nothing is waiting for approval." rows={rows.map((r) => ({
        id: r.id, href: "/super-admin/approvals", title: r.workflow.name, detail: `${r.requesterId === userId ? "You" : r.requester.name} · ${ago(r.createdAt)}`,
      }))} />
    </Panel>
  );
}

async function security() {
  const open = { status: { in: ["OPEN", "INVESTIGATING", "CONTAINED"] } } satisfies Prisma.SecurityIncidentWhereInput;
  const [total, serious, exports, tickets, rows] = await Promise.all([
    prisma.securityIncident.count({ where: open }),
    prisma.securityIncident.count({ where: { ...open, severity: { in: ["HIGH", "CRITICAL"] } } }),
    prisma.auditLog.count({ where: { action: { in: ["ADMIN_EXPORT", "WORKSPACE_AUDIT_EXPORTED"] }, createdAt: { gte: daysAgo(7) } } }),
    prisma.supportTicket.count({ where: { type: { in: ["SECURITY", "DATA_CORRECTION"] }, status: { in: ["OPEN", "IN_PROGRESS", "WAITING_ON_USER"] } } }),
    prisma.securityIncident.findMany({ where: open, orderBy: { createdAt: "asc" }, take: 5, select: { id: true, title: true, severity: true, status: true, createdAt: true } }),
  ]);
  return (
    <Panel title="Security and privacy" link={{ href: "/super-admin/security", label: "Open security centre" }}>
      <Stats>
        <StatCard label="Open incidents" value={total} tone={warnIf(total)} />
        <StatCard label="High or critical" value={serious} tone={warnIf(serious, "danger")} />
        <StatCard label="Data exports this week" value={exports} hint="Made by administrators" />
        <StatCard label="Security and data-correction tickets" value={tickets} tone={warnIf(tickets)} />
      </Stats>
      <WorkList title="Oldest open incidents" empty="No open incidents." rows={rows.map((i) => ({
        id: i.id, href: "/super-admin/security", title: i.title, detail: `${human(i.status)} · opened ${ago(i.createdAt)}`, badge: human(i.severity), urgent: ["HIGH", "CRITICAL"].includes(i.severity),
      }))} />
    </Panel>
  );
}

async function system() {
  const [latency, delivery, tickets] = await Promise.all([
    measureDatabaseLatency(), deliveryBacklog(),
    prisma.supportTicket.count({ where: { type: "TECHNICAL", status: { in: ["OPEN", "IN_PROGRESS", "WAITING_ON_USER"] } } }),
  ]);
  return (
    <Panel title="System" link={{ href: "/super-admin/system-health", label: "Open system health" }}>
      <Stats>
        <StatCard label="Database reply time" value={`${latency} ms`} />
        <StatCard label="Messages waiting to send" value={delivery.pending} hint="Email and push" />
        <StatCard label="Messages that gave up" value={delivery.exhausted} tone={warnIf(delivery.exhausted, "danger")} hint="After 5 attempts" />
        <StatCard label="Open technical tickets" value={tickets} tone={warnIf(tickets)} />
      </Stats>
    </Panel>
  );
}

async function content() {
  const now = new Date();
  const live = { active: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] } satisfies Prisma.AdWhereInput;
  const draft = { status: "DRAFT" } as const;
  const pick = { where: draft, orderBy: { updatedAt: "desc" }, take: 5, select: { id: true, title: true, updatedAt: true } } as const;
  const [published, ads, notices, articles, episodes] = await Promise.all([
    prisma.newsArticle.count({ where: { status: "PUBLISHED", publishedAt: { gte: daysAgo(30) } } }),
    prisma.ad.aggregate({ where: live, _count: { _all: true }, _sum: { impressions: true, clicks: true } }),
    prisma.notice.count({ where: { active: true } }),
    prisma.newsArticle.findMany(pick),
    prisma.podcastEpisode.findMany(pick),
  ]);
  const drafts = [...articles.map((d) => ({ ...d, kind: "Article" })), ...episodes.map((d) => ({ ...d, kind: "Podcast" }))]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 5);
  const views = ads._sum.impressions ?? 0;
  const clicks = ads._sum.clicks ?? 0;
  return (
    <Panel title="Content" link={{ href: "/admin/news", label: "Open news and podcasts" }}>
      <Stats>
        <StatCard label="Articles published, 30 days" value={published} />
        <StatCard label="Adverts running" value={ads._count._all} href="/admin/content" />
        <StatCard label="Advert clicks" value={clicks.toLocaleString()} hint={views ? `${((clicks / views) * 100).toFixed(1)}% of ${views.toLocaleString()} views` : "No views yet"} />
        <StatCard label="Notices showing" value={notices} href="/admin/content" />
      </Stats>
      <WorkList title="Drafts to finish" empty="No drafts." rows={drafts.map((d) => ({ id: d.id, href: "/admin/news", title: d.title, detail: `${d.kind} · edited ${ago(d.updatedAt)}` }))} />
    </Panel>
  );
}

async function growth() {
  const { series, users } = await getOverview();
  return (
    <Panel title="Growth" link={{ href: "/admin/reports", label: "Open reports" }}>
      <Stats>
        <StatCard label="Patients" value={users.patients.toLocaleString()} />
        <StatCard label="Doctors" value={users.doctors.toLocaleString()} />
        <StatCard label="Facilities" value={users.facilities.toLocaleString()} />
        <StatCard label="New accounts, 30 days" value={users.new30.toLocaleString()} />
      </Stats>
      <div className="grid gap-3 @3xl:grid-cols-3">
        {([["New registrations", series.registrations], ["Appointments booked", series.appointments], ["Payments received", series.payments]] as const).map(([label, data]) => (
          <Card key={label} className="beeline-card"><CardContent><BarChart data={data} label={label} /></CardContent></Card>
        ))}
      </div>
    </Panel>
  );
}

async function activity() {
  const { recentActivity } = await getOverview();
  return (
    <Panel title="Administrator activity" link={{ href: "/admin/activity?group=admin", label: "Open activity log" }}>
      <WorkList title="Latest actions" empty="No administrator actions recorded yet." rows={recentActivity.map((a) => ({ id: a.id, title: describeAction(a.action), detail: `${a.user?.name ?? "System"} · ${ago(a.createdAt)}` }))} />
    </Panel>
  );
}

const RENDER: Record<PanelId, (ctx: PanelContext) => Promise<ReactNode>> = {
  today, verification, support, calls, money, quality, licences, onboarding, approvals, security, system, content, growth, activity,
};

/** One panel. A failing panel says so in place, so the rest of the dashboard still works. */
export async function DashboardPanel({ id, ctx }: { id: PanelId; ctx: PanelContext }) {
  try {
    return await RENDER[id](ctx);
  } catch (error) {
    console.error(`Dashboard panel "${id}" failed:`, error);
    return <p role="alert" className="rounded-lg border border-border p-4 text-sm">This section could not be loaded. Refresh the page to try again.</p>;
  }
}

/** Roughly the size of a loaded panel, so the page below does not jump. */
export const PanelSkeleton = () => (
  <div role="status" aria-label="Loading section" className="@container space-y-3">
    <Skeleton className="h-11 w-48" />
    <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">{["a", "b", "c", "d"].map((key) => <Skeleton key={key} className="h-32" />)}</div>
    <Skeleton className="h-44" />
  </div>
);
