import { Stethoscope } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CreateReportDialog, EditDraftReportForm, ReportActions } from "@/components/lab/diagnostic-report-forms";
import { requireModulePage } from "@/lib/modules/page-guards";
import { prisma } from "@/lib/prisma";
import { formatClinicDateTime } from "@/lib/format";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  AWAITING_VERIFICATION: "Awaiting verification",
  FINALIZED: "Finalized",
  SENT: "Sent to hospital",
  AMENDED: "Amended",
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  DRAFT: "secondary",
  AWAITING_VERIFICATION: "default",
  FINALIZED: "default",
  SENT: "outline",
  AMENDED: "destructive",
};

// Diagnostic Centre Management — examination and report work queue
// (Module 03, Categories 03 and 04).
export default async function ExaminationsPage() {
  const { facilityId } = await requireModulePage("DIAGNOSTIC_CENTRE");

  const bookings = await prisma.facilityBooking.findMany({
    where: { service: { facilityId }, status: { not: "CANCELLED" } },
    orderBy: [{ preferredAt: "desc" }],
    take: 100,
    include: {
      patient: { select: { firstName: true, lastName: true, caseNumber: true } },
      service: { select: { name: true, category: true } },
      diagnosticReport: true,
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Diagnostic workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Examinations</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record examinations, draft reports, verify and sign them, and return
          them to the requesting hospital. Finalized reports are corrected only
          through traceable amendments.
        </p>
      </div>

      {bookings.length === 0 && (
        <Card><CardContent className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
          <Stethoscope className="h-5 w-5 shrink-0" aria-hidden="true" /> No examinations booked yet.
        </CardContent></Card>
      )}

      {bookings.map((b) => {
        const report = b.diagnosticReport;
        return (
          <Card key={b.id} className="beeline-card">
            <CardHeader className="pb-2"><CardTitle className="text-base">{b.serviceName}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold">
                  {b.patient.firstName} {b.patient.lastName}
                </p>
                <Badge variant="outline" className="rounded-lg text-xs">{b.patient.caseNumber}</Badge>
                {report && (
                  <Badge variant={STATUS_VARIANT[report.status] ?? "secondary"} className="rounded-lg text-xs">
                    {STATUS_LABEL[report.status]}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Appointment {formatClinicDateTime(b.preferredAt)} · {b.workflowStage.toLowerCase().replace(/_/g, " ")}
              </p>
              {!report && <CreateReportDialog bookingId={b.id} serviceName={b.serviceName} />}
              {report && report.status === "DRAFT" && (
                <div className="space-y-3">
                  <EditDraftReportForm reportId={report.id} />
                </div>
              )}
              {report && <ReportActions reportId={report.id} status={report.status} />}
              {report && report.status === "AWAITING_VERIFICATION" && (
                <p className="text-xs text-muted-foreground">The report is ready for a verifying professional.</p>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
