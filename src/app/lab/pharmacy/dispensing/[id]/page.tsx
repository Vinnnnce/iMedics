import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireHisPage } from "@/lib/his/page";
import { formatDate } from "@/lib/format";
import { fulfilmentView } from "@/lib/pharmacy/fulfilment-service";
import { FULFILMENT_STATUS_LABEL, describeAlert } from "@/lib/pharmacy/fulfilment";
import { FulfilmentActions } from "@/components/pharmacy/fulfilment-actions";
import { writeAudit } from "@/lib/audit";

export default async function DispensingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, facility } = await requireHisPage("REVIEW_MEDICATIONS", ["PHARMACY"]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let view: Awaited<ReturnType<typeof fulfilmentView>>;
  try {
    view = await fulfilmentView(facility.id, id, user.id);
  } catch {
    notFound();
  }
  const { request, alerts, approvers } = view;
  // A pharmacist opening a patient's prescription is a record view: attribute it.
  await writeAudit({ userId: user.id, actorRole: user.role, facilityId: facility.id, patientId: request.patientId, action: "PHARMACY_FULFILMENT_VIEWED", resourceType: "PrescriptionFulfilment", resourceId: id });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href="/lab/pharmacy/dispensing" className="text-xs text-muted-foreground hover:underline print:hidden">← All requests</Link>
          <h1 className="mt-2 break-words text-2xl font-bold tracking-tight sm:text-3xl">{request.patient.firstName} {request.patient.lastName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{request.patient.caseNumber} · prescribed by {request.prescription.doctor.user.name} · sent {formatDate(request.requestedAt)}</p>
        </div>
        <Badge variant={request.status === "DISPENSED" ? "secondary" : "outline"} className="rounded-lg">{FULFILMENT_STATUS_LABEL[request.status]}</Badge>
      </div>

      {alerts.length > 0 && (
        <Card className="border-destructive/40"><CardContent className="space-y-2 p-4" role="alert">
          <p className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Safety alerts</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {alerts.map((a, i) => <li key={i}><span className="font-medium">{a.drug}:</span> {describeAlert(a)}</li>)}
          </ul>
        </CardContent></Card>
      )}

      <Card className="beeline-card"><CardContent className="overflow-x-auto p-4">
        <table className="w-full min-w-[28rem] text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Medicine</th><th className="py-2 text-right font-medium">Prescribed</th><th className="py-2 text-right font-medium">Dispensed</th></tr></thead>
          <tbody>
            {request.items.map((i) => {
              const detail = request.prescription.items.find((p) => p.id === i.prescriptionItemId);
              return (
                <tr key={i.id} className="border-b last:border-0">
                  <td className="py-2">{i.drugName}{detail?.strength ? ` (${detail.strength})` : ""}
                    <span className="block text-xs text-muted-foreground">{[detail?.dose, detail?.route, detail?.frequencyText ?? detail?.frequency, detail?.duration ? `for ${detail.duration}` : null].filter(Boolean).join(" · ")}</span>
                    {i.substitutedWith && <span className="block text-xs text-muted-foreground">Substituted with {i.substitutedWith}: {i.substitutionReason}</span>}
                    {i.quantityPrescribed === 0 && <span className="block text-xs text-destructive">No quantity stated by the prescriber</span>}</td>
                  <td className="py-2 text-right">{i.quantityPrescribed}</td>
                  <td className="py-2 text-right">{i.quantityDispensed}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent></Card>

      {request.dispenses.length > 0 && (
        <section className="space-y-2" aria-labelledby="dispenses-h">
          <h2 id="dispenses-h" className="text-lg font-semibold">Dispensed</h2>
          {request.dispenses.map((d) => (
            <Card key={d.id} className="beeline-card"><CardContent className="p-3 text-sm">
              {d.quantity} × {d.medicationName} <span className="text-muted-foreground">· {formatDate(d.dispensedAt)}{d.controlled ? " · controlled, second approver recorded" : ""}</span>
              <span className="block text-xs text-muted-foreground">Batches: {(d.allocations as { batchNumber: string | null; quantity: number }[]).map((a) => `${a.batchNumber ?? "batch"} (${a.quantity})`).join(", ")}</span>
            </CardContent></Card>
          ))}
        </section>
      )}

      {request.status === "REJECTED" && <p className="text-sm text-muted-foreground">Declined: {request.rejectedReason}</p>}
      {request.completedAt && <p className="text-sm text-muted-foreground">Handed over {formatDate(request.completedAt)} after counselling and acknowledgement.</p>}

      <FulfilmentActions
        id={request.id} status={request.status} alertCount={alerts.length} approvers={approvers} counselled={!!request.counselledAt}
        items={request.items.map((i) => ({ id: i.id, drugName: i.drugName, prescribed: i.quantityPrescribed, dispensed: i.quantityDispensed, substitutedWith: i.substitutedWith }))}
      />
    </div>
  );
}
