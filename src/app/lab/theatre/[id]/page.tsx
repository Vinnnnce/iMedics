import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHisPage } from "@/lib/his/page";
import { prisma } from "@/lib/prisma";
import { formatClinicDateTime } from "@/lib/format";
import { OPERATION_STATUS_LABEL } from "@/lib/theatre/constants";
import { OperationActions } from "@/components/theatre/operation-actions";

export default async function OperationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { facility, can } = await requireHisPage("VIEW_OPERATIONS");
  const operation = await prisma.operation.findFirst({
    where: { id, facilityId: facility.id },
    include: {
      patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, bloodGroup: true, genotype: true } },
      admission: { select: { id: true, status: true, ward: true, bed: true, currentWard: { select: { name: true } }, currentBed: { select: { label: true } } } },
      theatre: true,
      department: { select: { name: true } },
      team: { include: { staff: { select: { id: true, fullName: true, professionalTitle: true, specialty: true } } } },
      events: { orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true } } } },
    },
  });
  if (!operation) notFound();

  const rows: { label: string; value: string | null }[] = [
    { label: "Procedure", value: operation.plannedProcedure ?? operation.name },
    { label: "Diagnosis", value: operation.diagnosis },
    { label: "Classification", value: (operation.classification ?? "unclassified").replace("_", " ") },
    { label: "Urgency", value: operation.urgency },
    { label: "Anaesthesia", value: operation.anaesthesiaType },
    { label: "Theatre", value: operation.theatre ? `${operation.theatre.name}${operation.theatre.code ? ` · ${operation.theatre.code}` : ""}` : "Not assigned" },
    { label: "Scheduled", value: `${formatClinicDateTime(operation.scheduledStart)} (${operation.expectedMinutes} min)` },
    { label: "Actual start", value: operation.actualStart ? formatClinicDateTime(operation.actualStart) : null },
    { label: "Actual end", value: operation.actualEnd ? formatClinicDateTime(operation.actualEnd) : null },
    { label: "Department", value: operation.department?.name ?? null },
    { label: "Postoperative destination", value: operation.postopDestination },
    { label: "Postoperative diagnosis", value: operation.postopDiagnosis },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/lab/theatre" className="text-xs text-primary hover:underline">← Operating theatre</Link>
          <h1 className="mt-1 break-words text-2xl font-bold tracking-tight sm:text-3xl">{operation.name}</h1>
          <p className="text-sm text-muted-foreground">{operation.operationNumber} · {OPERATION_STATUS_LABEL[operation.status]}</p>
        </div>
        {operation.patient && (
          <div className="rounded-xl border bg-card p-3 text-sm">
            <Link href={`/lab/patients/${operation.patient.id}`} className="font-medium hover:underline">{operation.patient.firstName} {operation.patient.lastName}</Link>
            <p className="text-xs text-muted-foreground">{operation.patient.caseNumber} · {operation.patient.gender}</p>
            {operation.admission && <p className="text-xs text-muted-foreground">{operation.admission.currentWard?.name ?? operation.admission.ward} {operation.admission.currentBed ? `/ ${operation.admission.currentBed.label}` : ""} · {operation.admission.status}</p>}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-sm font-semibold">Operation details</h2>
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {rows.map((r) => (
                <div key={r.label}>
                  <dt className="text-xs text-muted-foreground">{r.label}</dt>
                  <dd>{r.value || "—"}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-sm font-semibold">Blood plan</h2>
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-muted-foreground">Blood group on operation</dt><dd>{operation.bloodGroup ? `${operation.bloodGroup}${operation.rhesusFactor ?? ""}` : "not recorded"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Source</dt><dd>{operation.bloodGroupSource ?? "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Patient record</dt><dd>{operation.patient?.bloodGroup ?? "not recorded"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Estimated loss</dt><dd>{operation.estimatedBloodLossMl === null ? "not estimated" : `${operation.estimatedBloodLossMl} ml`}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Actual loss</dt><dd>{operation.actualBloodLossMl === null ? "not recorded" : `${operation.actualBloodLossMl} ml`}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Crossmatched</dt><dd>{operation.bloodUnitsCrossmatched} of {operation.bloodUnitsRequested} requested</dd></div>
            </dl>
            {operation.bloodGroup && operation.patient?.bloodGroup && operation.bloodGroup !== operation.patient.bloodGroup && (
              <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">The blood group on this operation differs from the patient record. Verify the source before transfusion.</p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Blood bank confirmed: {operation.bloodBankConfirmed ? "yes" : "no"}. Estimated and actual loss are recorded separately.</p>
          </section>

          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-sm font-semibold">Surgical team</h2>
            {operation.team.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No team assigned.</p> : (
              <ul className="mt-2 divide-y text-sm">
                {operation.team.map((m) => (
                  <li key={m.id} className="flex justify-between py-1.5 text-xs">
                    <span>{m.staff.fullName} <span className="text-muted-foreground">{m.staff.professionalTitle ?? ""}{m.staff.specialty ? ` · ${m.staff.specialty}` : ""}</span></span>
                    <span className="text-muted-foreground">{m.role.replace(/_/g, " ").toLowerCase()}{m.confirmed ? " · confirmed" : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(operation.postopNotes || operation.complications || operation.theatreNotes) && (
            <section className="rounded-xl border bg-card p-4 text-sm">
              <h2 className="text-sm font-semibold">Operative record</h2>
              {operation.postopNotes && <p className="mt-2 whitespace-pre-wrap">{operation.postopNotes}</p>}
              {operation.complications && <p className="mt-2 text-xs text-red-700">Complications: {operation.complications}</p>}
              {operation.theatreNotes && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{operation.theatreNotes}</p>}
            </section>
          )}
        </div>

        <div className="space-y-4">
          <OperationActions operationId={operation.id} status={operation.status} canManage={can("MANAGE_OPERATIONS")} />
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-sm font-semibold">Audit trail</h2>
            {operation.events.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No events.</p> : (
              <ol className="mt-2 space-y-2 text-xs">
                {operation.events.map((e) => (
                  <li key={e.id} className="border-l-2 pl-2">
                    <p className="font-medium">{OPERATION_STATUS_LABEL[e.status]}</p>
                    <p className="text-muted-foreground">{e.note}</p>
                    <p className="text-[11px] text-muted-foreground">{formatClinicDateTime(e.createdAt)}{e.actor ? ` · ${e.actor.name}` : ""}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
