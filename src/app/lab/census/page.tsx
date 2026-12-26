import Link from "next/link";
import { BedDouble, Download, LogOut, Users } from "lucide-react";
import { requireHisPage } from "@/lib/his/page";
import { prisma } from "@/lib/prisma";
import { formatClinicDateTime } from "@/lib/format";
import { loadRegister } from "@/lib/census/register";
import { censusSummary } from "@/lib/census/summary";

const STATUSES = ["ACTIVE", "DISCHARGED", "TRANSFERRED", "CANCELLED", "ALL"] as const;

export default async function CensusPage({ searchParams }: { searchParams: Promise<{ status?: string; department?: string; subdepartment?: string; ward?: string; q?: string; from?: string; to?: string; page?: string }> }) {
  const sp = await searchParams;
  const { facility, can } = await requireHisPage("REGISTER_PATIENTS");
  const status = STATUSES.find((s) => s === sp.status) ?? "ACTIVE";
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const limit = 100;

  const [departments, wards, summary] = await Promise.all([
    prisma.facilityDepartment.findMany({
      where: { facilityId: facility.id, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, parentId: true },
    }),
    prisma.ward.findMany({ where: { facilityId: facility.id, status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, departmentId: true } }),
    censusSummary(facility.id),
  ]);

  const rows = await loadRegister(facility.id, {
    status,
    departmentId: sp.department || undefined,
    subdepartmentId: sp.subdepartment || undefined,
    wardId: sp.ward || undefined,
    q: sp.q?.trim().slice(0, 80) || undefined,
    from: sp.from ? new Date(sp.from) : undefined,
    to: sp.to ? new Date(sp.to) : undefined,
    limit: limit + 1,
  });
  const hasMore = rows.length > limit;
  const visible = rows.slice((page - 1) * limit, (page - 1) * limit + limit);
  const parents = departments.filter((d) => !d.parentId);
  const subdepartments = departments.filter((d) => d.parentId === sp.department);
  const filteredWards = wards.filter((w) => (sp.subdepartment ? w.departmentId === sp.subdepartment : sp.department ? parents.concat(subdepartments).some((d) => d.id === sp.department) && (w.departmentId === sp.department || w.departmentId === sp.subdepartment) : true));
  const exportQuery = new URLSearchParams({ status, ...(sp.department ? { departmentId: sp.department } : {}), ...(sp.ward ? { wardId: sp.ward } : {}), ...(sp.q ? { q: sp.q } : {}) }).toString();

  const cards = [
    { label: "Inpatients", value: summary.totals.admitted, hint: `${summary.totals.emergencyAdmissions} emergency · ${summary.totals.plannedAdmissions} planned`, icon: Users },
    { label: "Admitted today", value: summary.totals.newAdmissionsToday, hint: `${summary.totals.dischargesToday} discharged today`, icon: LogOut },
    { label: "Occupancy", value: `${summary.totals.occupancyPct}%`, hint: `${summary.totals.occupiedBeds}/${summary.totals.totalBeds} beds · ${summary.totals.availableBeds} free`, icon: BedDouble },
    { label: "Average stay", value: `${summary.totals.averageLengthOfStay}d`, hint: `${summary.totals.transfersToday} transfers · ${summary.totals.awaitingDischarge} awaiting discharge`, icon: Users },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hospital workspace</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Patient register</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Admissions, discharges, transfers and bed occupancy, built from live admission records.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {["csv", "xlsx", "pdf"].map((format) => (
            <a key={format} href={`/api/facility/census/export?format=${format}&${exportQuery}`} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-muted">
              <Download className="h-3.5 w-3.5" /> {format.toUpperCase()}
            </a>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{c.label}</span><c.icon className="h-4 w-4" aria-hidden /></div>
            <p className="mt-2 text-2xl font-semibold">{c.value}</p>
            <p className="text-xs text-muted-foreground">{c.hint}</p>
          </div>
        ))}
      </div>

      <form method="get" className="grid gap-2 rounded-xl border bg-card p-3 text-sm md:grid-cols-3 lg:grid-cols-6">
        <label className="text-xs">Status<select name="status" defaultValue={status} className="h-9 w-full rounded-lg border px-2">{STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</select></label>
        <label className="text-xs">Department<select name="department" defaultValue={sp.department ?? ""} className="h-9 w-full rounded-lg border px-2"><option value="">All</option>{parents.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-xs">Subdepartment<select name="subdepartment" defaultValue={sp.subdepartment ?? ""} className="h-9 w-full rounded-lg border px-2"><option value="">All</option>{subdepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-xs">Ward<select name="ward" defaultValue={sp.ward ?? ""} className="h-9 w-full rounded-lg border px-2"><option value="">All</option>{filteredWards.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        <label className="text-xs">From<input type="date" name="from" defaultValue={sp.from ?? ""} className="h-9 w-full rounded-lg border px-2" /></label>
        <label className="text-xs">To<input type="date" name="to" defaultValue={sp.to ?? ""} className="h-9 w-full rounded-lg border px-2" /></label>
        <label className="text-xs md:col-span-2">Search<input name="q" defaultValue={sp.q ?? ""} placeholder="Name, case number or phone" className="h-9 w-full rounded-lg border px-2" /></label>
        <div className="flex items-end gap-2"><button className="h-9 rounded-lg border px-3 text-xs">Apply filters</button><Link href="/lab/census" className="h-9 rounded-lg px-2 py-2 text-xs text-muted-foreground hover:underline">Reset</Link></div>
      </form>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[1250px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr className="border-b">
              <th className="p-3">Patient</th>
              <th className="p-3">Admission</th>
              <th className="p-3">Location</th>
              <th className="p-3">Doctor / nurse</th>
              <th className="p-3">Diagnosis</th>
              <th className="p-3">Type</th>
              <th className="p-3">Length of stay</th>
              <th className="p-3">Procedures</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && <tr><td colSpan={9} className="p-8 text-center text-sm text-muted-foreground">No admissions match these filters.</td></tr>}
            {visible.map((row) => {
              const end = row.dischargeDate ?? null;
              const days = Math.max(0, Math.round(((end ?? new Date()).getTime() - row.admissionDate.getTime()) / 86_400_000));
              return (
                <tr key={row.id} className="border-b last:border-0 align-top">
                  <td className="p-3">
                    <Link href={`/lab/patients/${row.patient.id}`} className="font-medium hover:underline">{row.patient.firstName} {row.patient.lastName}</Link>
                    <div className="text-xs text-muted-foreground">{row.patient.caseNumber} · {row.patient.gender} · {row.age}y{row.patient.bloodGroup ? ` · ${row.patient.bloodGroup}` : ""}</div>
                  </td>
                  <td className="p-3 text-xs">{formatClinicDateTime(row.admissionDate)}{row.dischargeDate ? <div className="text-muted-foreground">out {formatClinicDateTime(row.dischargeDate)}</div> : null}</td>
                  <td className="p-3 text-xs">{row.department ?? "—"}<div className="text-muted-foreground">{row.wardName ?? "no ward"}{row.bedLabel ? ` / ${row.bedLabel}` : ""}</div></td>
                  <td className="p-3 text-xs">{row.admittingDoctor?.user.name ?? "—"}<div className="text-muted-foreground">{row.nurse ?? "no nurse assigned"}</div></td>
                  <td className="p-3 max-w-[240px] text-xs">{row.workingDiagnosis ?? row.diagnosisName ?? "—"}</td>
                  <td className="p-3 text-xs">{row.admissionType.replace(/_/g, " ").toLowerCase()}<div className="text-muted-foreground">{row.insuranceType ?? "self-pay"}</div></td>
                  <td className="p-3 text-xs">{days}d</td>
                  <td className="p-3 text-xs">
                    {row.manipulations.length === 0 ? <span className="text-muted-foreground">—</span> : (
                      <ul className="space-y-0.5">
                        {row.manipulations.map((m) => <li key={m.id}><Link href={`/lab/theatre/${m.id}`} className="hover:underline">{m.name}</Link> <span className="text-muted-foreground">{m.status.toLowerCase()}</span></li>)}
                      </ul>
                    )}
                  </td>
                  <td className="p-3 text-xs"><span className={`rounded-full px-2 py-0.5 ${row.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : row.status === "DISCHARGED" ? "bg-slate-100 text-slate-700" : "bg-amber-100 text-amber-800"}`}>{row.status.toLowerCase()}</span>{row.disposition ? <div className="mt-1 text-muted-foreground">{row.disposition}</div> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Showing {visible.length} record(s){hasMore ? " — refine filters for more precision" : ""}</span>
        {can("REGISTER_PATIENTS") && <Link href={`/api/facility/census/export?format=pdf&${exportQuery}`} className="text-primary hover:underline">Download signed register (PDF)</Link>}
      </div>
    </div>
  );
}
