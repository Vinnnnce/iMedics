import Link from "next/link";
import { Activity, CalendarDays, ClipboardList, Clock, Droplets } from "lucide-react";
import { requireHisPage } from "@/lib/his/page";
import { prisma } from "@/lib/prisma";
import { formatClinicDateTime } from "@/lib/format";
import { OPERATION_STATUS_LABEL, ACTIVE_OPERATION_STATUSES } from "@/lib/theatre/constants";
import { ScheduleOperation } from "@/components/theatre/schedule-operation";

type View = "schedule" | "whiteboard" | "week" | "reports";

const DAY_LABEL = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function startOfWeek(offsetWeeks: number) {
  const now = new Date();
  const day = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day + offsetWeeks * 7);
  return monday;
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

const STATUS_TONE: Record<string, string> = {
  SCHEDULED: "bg-slate-100 text-slate-700",
  CONFIRMED: "bg-sky-100 text-sky-800",
  PATIENT_PREP: "bg-indigo-100 text-indigo-800",
  IN_THEATRE: "bg-violet-100 text-violet-800",
  IN_PROGRESS: "bg-amber-100 text-amber-900",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  POSTOP_RECOVERY: "bg-teal-100 text-teal-800",
  CANCELLED: "bg-red-100 text-red-800",
  POSTPONED: "bg-orange-100 text-orange-800",
};

const time = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export default async function TheatrePage({ searchParams }: { searchParams: Promise<{ view?: string; week?: string; date?: string }> }) {
  const sp = await searchParams;
  const { facility, can } = await requireHisPage("VIEW_OPERATIONS");
  const view = (["schedule", "whiteboard", "week", "reports"].includes(sp.view ?? "") ? sp.view : "schedule") as View;
  const weekOffset = Math.max(-8, Math.min(8, Number(sp.week ?? 0) || 0));
  const weekStart = startOfWeek(weekOffset);
  const weekEnd = addDays(weekStart, 7);

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = addDays(dayStart, 1);
  const monthStart = addDays(dayStart, -30);

  const [theatres, operations, upcoming, analyticsRaw] = await Promise.all([
    prisma.operationTheatre.findMany({
      where: { facilityId: facility.id, active: true },
      orderBy: { name: "asc" },
      include: { _count: { select: { operations: { where: { status: { in: ACTIVE_OPERATION_STATUSES } } } } } },
    }),
    prisma.operation.findMany({
      where: view === "week"
        ? { facilityId: facility.id, scheduledStart: { gte: weekStart, lt: weekEnd } }
        : { facilityId: facility.id, scheduledStart: { gte: dayStart, lt: addDays(dayStart, 30) } },
      orderBy: [{ scheduledStart: "asc" }],
      take: 300,
      include: {
        patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true, bloodGroup: true } },
        theatre: { select: { name: true } },
        department: { select: { name: true } },
        team: { include: { staff: { select: { fullName: true, facilityRole: true } } } },
      },
    }),
    prisma.operation.findMany({
      where: { facilityId: facility.id, scheduledStart: { gte: dayStart, lt: addDays(dayStart, 7) }, status: { in: ACTIVE_OPERATION_STATUSES } },
      orderBy: { scheduledStart: "asc" },
      take: 40,
      select: {
        id: true, operationNumber: true, name: true, status: true, urgency: true, scheduledStart: true, expectedMinutes: true,
        patient: { select: { firstName: true, lastName: true, caseNumber: true } },
        theatre: { select: { name: true } },
      },
    }),
    prisma.operation.groupBy({
      by: ["status"],
      where: { facilityId: facility.id, scheduledStart: { gte: monthStart } },
      _count: { _all: true },
    }),
  ]);

  const monthOps = await prisma.operation.findMany({
    where: { facilityId: facility.id, scheduledStart: { gte: monthStart } },
    select: { status: true, urgency: true, actualStart: true, actualEnd: true, estimatedBloodLossMl: true, actualBloodLossMl: true, complications: true },
  });
  const completed = monthOps.filter((o) => o.status === "COMPLETED");
  const durations = completed
    .map((o) => (o.actualStart && o.actualEnd ? (o.actualEnd.getTime() - o.actualStart.getTime()) / 60000 : null))
    .filter((v): v is number => v !== null && v > 0);
  const averageDuration = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
  const estimatedLoss = monthOps.reduce((sum, o) => sum + (o.estimatedBloodLossMl ?? 0), 0);
  const actualLoss = monthOps.reduce((sum, o) => sum + (o.actualBloodLossMl ?? 0), 0);
  const theatreMinutes = durations.reduce((a, b) => a + b, 0);
  const utilization = theatres.length ? Math.round((theatreMinutes / (theatres.length * 30 * 8 * 60)) * 100) : 0;
  const totals = {
    operations: monthOps.length,
    completed: completed.length,
    cancelled: monthOps.filter((o) => o.status === "CANCELLED").length,
    postponed: monthOps.filter((o) => o.status === "POSTPONED").length,
    emergency: monthOps.filter((o) => o.urgency === "EMERGENCY").length,
    complications: monthOps.filter((o) => Boolean(o.complications)).length,
  };
  const statusBreakdown = analyticsRaw.map((r) => ({ status: r.status, count: r._count._all }));

  const tabs: { key: View; label: string }[] = [
    { key: "schedule", label: "Operating list" },
    { key: "whiteboard", label: "Theatre whiteboard" },
    { key: "week", label: "Week view" },
    { key: "reports", label: "Reports" },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hospital workspace</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Operating theatre</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Surgical schedule, theatre utilisation, team assignment and the full operative record — linked to the
            patient&apos;s admission and case file.
          </p>
        </div>
        {can("MANAGE_OPERATIONS") && <ScheduleOperation />}
      </div>

      <nav className="flex flex-wrap gap-1 border-b" aria-label="Theatre views">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/lab/theatre?view=${t.key}`}
            aria-current={view === t.key ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${view === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        ))}
        <Link href="/lab/theatre/theatres" className="ml-auto px-3 py-2 text-xs text-primary hover:underline">Manage theatres</Link>
      </nav>

      {view === "schedule" && (
        <section className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Today and upcoming", value: operations.filter((o) => o.scheduledStart >= dayStart && o.scheduledStart < dayEnd).length, hint: "operations today", icon: CalendarDays },
              { label: "In theatre now", value: operations.filter((o) => ["IN_THEATRE", "IN_PROGRESS"].includes(o.status)).length, hint: "live cases", icon: Activity },
              { label: "Theatres available", value: theatres.filter((t) => t.status === "AVAILABLE").length, hint: `${theatres.length} total`, icon: ClipboardList },
              { label: "Awaiting blood", value: operations.filter((o) => o.transfusionRequired && !o.bloodBankConfirmed).length, hint: "transfusion planned", icon: Droplets },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border bg-card p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{card.label}</span><card.icon className="h-4 w-4" aria-hidden /></div>
                <p className="mt-2 text-2xl font-semibold">{card.value}</p>
                <p className="text-xs text-muted-foreground">{card.hint}</p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[1180px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr className="border-b">
                  <th className="p-3">Operation</th>
                  <th className="p-3">Schedule</th>
                  <th className="p-3">Theatre</th>
                  <th className="p-3">Patient</th>
                  <th className="p-3">Surgeon</th>
                  <th className="p-3">Anaesthetist</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">Blood</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {operations.length === 0 && (
                  <tr><td colSpan={9} className="p-6 text-center text-sm text-muted-foreground">No operations scheduled in this period.</td></tr>
                )}
                {operations.map((op) => {
                  const surgeon = op.team.find((m) => m.role === "LEAD_SURGEON")?.staff.fullName ?? "—";
                  const anaesthetist = op.team.find((m) => m.role === "ANAESTHESIOLOGIST")?.staff.fullName ?? "—";
                  return (
                    <tr key={op.id} className="border-b last:border-0 align-top">
                      <td className="p-3">
                        <Link href={`/lab/theatre/${op.id}`} className="font-medium hover:underline">{op.name}</Link>
                        <div className="text-xs text-muted-foreground">{op.operationNumber} · {(op.classification ?? "unclassified").toLowerCase().replace("_", " ")}</div>
                        {op.urgency === "EMERGENCY" && <span className="mt-1 inline-block rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">EMERGENCY</span>}
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-medium">{op.scheduledStart.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</div>
                        <div>{time(op.scheduledStart)}–{op.expectedEnd ? time(op.expectedEnd) : `${op.expectedMinutes} min`}</div>
                      </td>
                      <td className="p-3 text-xs">{op.theatre?.name ?? <span className="text-amber-700">Unassigned</span>}</td>
                      <td className="p-3 text-xs">
                        <Link href={`/lab/patients/${op.patient.id}`} className="font-medium hover:underline">{op.patient.firstName} {op.patient.lastName}</Link>
                        <div className="text-muted-foreground">{op.patient.caseNumber}</div>
                      </td>
                      <td className="p-3 text-xs">{surgeon}</td>
                      <td className="p-3 text-xs">{anaesthetist}</td>
                      <td className="p-3 text-xs">{op.department?.name ?? "—"}</td>
                      <td className="p-3 text-xs">
                        {op.bloodGroup ? `${op.bloodGroup}${op.rhesusFactor ?? ""}` : <span className="text-muted-foreground">not recorded</span>}
                        {op.transfusionRequired && <div className={op.bloodBankConfirmed ? "text-emerald-700" : "text-red-700"}>{op.bloodUnitsCrossmatched}/{op.bloodUnitsRequested} crossmatched</div>}
                      </td>
                      <td className="p-3">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_TONE[op.status] ?? "bg-slate-100"}`}>{OPERATION_STATUS_LABEL[op.status]}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {view === "whiteboard" && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Live whiteboard</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {theatres.map((t) => {
              const list = operations.filter((o) => o.theatreId === t.id && ACTIVE_OPERATION_STATUSES.includes(o.status));
              const current = list.find((o) => ["IN_THEATRE", "IN_PROGRESS"].includes(o.status));
              return (
                <div key={t.id} className="rounded-xl border bg-card p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">{t.name}{t.code ? ` · ${t.code}` : ""}</h3>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${t.status === "AVAILABLE" ? "bg-emerald-100 text-emerald-800" : t.status === "IN_USE" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600"}`}>{t.status.replace("_", " ")}</span>
                  </div>
                  {current ? (
                    <div className="mt-3 space-y-1 text-xs">
                      <p className="font-medium">{current.name}</p>
                      <p>{current.patient.firstName} {current.patient.lastName} · {current.patient.caseNumber}</p>
                      <p className="text-muted-foreground">Started {current.actualStart ? time(current.actualStart) : time(current.scheduledStart)} · {current.expectedMinutes} min planned</p>
                    </div>
                  ) : <p className="mt-3 text-xs text-muted-foreground">No case in progress.</p>}
                  <ul className="mt-3 space-y-1 border-t pt-2 text-xs">
                    {list.slice(0, 5).map((o) => (
                      <li key={o.id} className="flex justify-between gap-2"><span className="truncate">{time(o.scheduledStart)} · {o.name}</span><span className="text-muted-foreground">{OPERATION_STATUS_LABEL[o.status]}</span></li>
                    ))}
                    {list.length === 0 && <li className="text-muted-foreground">Nothing scheduled.</li>}
                  </ul>
                </div>
              );
            })}
            {theatres.length === 0 && <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No theatres configured yet.</p>}
          </div>
        </section>
      )}

      {view === "week" && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Week of {weekStart.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}</h2>
            <div className="flex gap-2 text-xs">
              <Link href={`/lab/theatre?view=week&week=${weekOffset - 1}`} className="rounded-lg border px-2 py-1">Previous</Link>
              <Link href="/lab/theatre?view=week" className="rounded-lg border px-2 py-1">This week</Link>
              <Link href={`/lab/theatre?view=week&week=${weekOffset + 1}`} className="rounded-lg border px-2 py-1">Next</Link>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <div className="grid min-w-[900px] grid-cols-7 divide-x">
              {DAY_LABEL.map((label, i) => {
                const day = addDays(weekStart, i);
                const dayOps = operations.filter((o) => o.scheduledStart >= day && o.scheduledStart < addDays(day, 1));
                return (
                  <div key={label} className="min-h-[220px] p-2">
                    <p className="text-xs font-semibold">{label} <span className="font-normal text-muted-foreground">{day.getDate()}</span></p>
                    <ul className="mt-2 space-y-1">
                      {dayOps.map((o) => (
                        <li key={o.id}>
                          <Link href={`/lab/theatre/${o.id}`} className={`block rounded border-l-2 bg-muted/40 p-1.5 text-[11px] hover:bg-muted ${o.urgency === "EMERGENCY" ? "border-l-red-500" : "border-l-primary"}`}>
                            <span className="font-medium">{time(o.scheduledStart)} {o.name}</span>
                            <span className="block text-muted-foreground">{o.theatre?.name ?? "No theatre"} · {o.patient.lastName}</span>
                          </Link>
                        </li>
                      ))}
                      {dayOps.length === 0 && <li className="text-[11px] text-muted-foreground">—</li>}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {view === "reports" && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Theatre report <span className="text-sm font-normal text-muted-foreground">last 30 days</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Operations", value: totals.operations, sub: `${totals.emergency} emergency` },
              { label: "Completed", value: totals.completed, sub: `${totals.cancelled} cancelled · ${totals.postponed} postponed` },
              { label: "Average duration", value: `${averageDuration} min`, sub: `${durations.length} timed cases` },
              { label: "Theatre utilisation", value: `${utilization}%`, sub: `${theatreMinutes} theatre minutes` },
            ].map((c) => (
              <div key={c.label} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{c.label}</p>
                <p className="mt-1 text-2xl font-semibold">{c.value}</p>
                <p className="text-xs text-muted-foreground">{c.sub}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border bg-card p-4 text-sm">
              <h3 className="text-sm font-semibold">Status breakdown</h3>
              <ul className="mt-2 space-y-1 text-xs">
                {statusBreakdown.sort((a, b) => b.count - a.count).map((r) => (
                  <li key={r.status} className="flex justify-between"><span>{OPERATION_STATUS_LABEL[r.status]}</span><span className="font-medium">{r.count}</span></li>
                ))}
                {statusBreakdown.length === 0 && <li className="text-muted-foreground">No data.</li>}
              </ul>
            </div>
            <div className="rounded-xl border bg-card p-4 text-sm">
              <h3 className="text-sm font-semibold">Blood loss</h3>
              <p className="mt-2 flex items-center gap-2 text-xs"><Clock className="h-3.5 w-3.5" /> Estimated {estimatedLoss} ml · Actual recorded {actualLoss} ml</p>
              <p className="mt-1 text-xs text-muted-foreground">Estimated and actual values are tracked separately; missing actual values are not inferred from estimates.</p>
              <p className="mt-3 text-xs">Complications recorded: <span className="font-medium">{totals.complications}</span></p>
            </div>
          </div>
        </section>
      )}

      <p className="text-xs text-muted-foreground">Next 7 days: {upcoming.length} active case(s). Last updated {formatClinicDateTime(new Date())}.</p>
    </div>
  );
}
