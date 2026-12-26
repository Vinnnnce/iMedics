import { InvestigationReportFolders } from "@/components/investigations/report-folders";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FileDownloadButton } from "@/components/shared/file-download";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { aiAnalysisForViewer } from "@/lib/ai-view";
import { formatDate } from "@/lib/format";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

const FLAG_LABEL: Record<string, string> = { NORMAL: "Normal", LOW: "Low", HIGH: "High", CRITICAL_LOW: "Very low", CRITICAL_HIGH: "Very high" };
const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export default async function PatientResultsPage() {
  const user = await requirePageRole("PATIENT");

  const patientRow = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  const results = await prisma.labResult.findMany({
    where: { patient: { userId: user.id, deletedAt: null }, status: { not: "REJECTED" } },
    orderBy: { testDate: "desc" },
    take: 50,
    include: {
      values: { orderBy: { name: "asc" } },
      files: { select: { id: true, fileName: true } },
      aiAnalysis: true,
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Lab Results</h1>
            <p className="mt-2 text-muted-foreground">Your test results. Please discuss them with your doctor.</p>
          </div>
          <Link href="/patient/lab-results/upload" className={buttonVariants({ className: "rounded-full" })}>
            Upload laboratory report
          </Link>
        </div>
      </div>

      {results.length === 0 && <p className="rounded-3xl border border-dashed p-6 text-sm text-muted-foreground">You have no lab results yet.</p>}

      {results.map(({ aiAnalysis, ...r }) => {
        // Patients only ever see AI text that a doctor has approved.
        const summary = aiAnalysisForViewer(aiAnalysis, "PATIENT");
        const view = (summary && "patientView" in summary ? summary.patientView : null) as { title?: string; body?: unknown; next_steps?: string; disclaimer?: string } | null;

        return (
          <Card key={r.id} className="rounded-3xl border-border/80 shadow-none">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                {r.panelType}
                <Badge variant="outline" className="rounded-lg text-xs">{formatDate(r.testDate)}</Badge>
                {r.status !== "VERIFIED" && (
                  <Badge variant="outline" className="rounded-lg text-xs">
                    {r.status === "PENDING" ? "Patient-submitted · awaiting verification" : "Processing"}
                  </Badge>
                )}
                {r.labName && <span className="text-xs font-normal text-muted-foreground">{r.labName}</span>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {r.values.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Test</th>
                        <th className="py-2 pr-3 font-medium">Result</th>
                        <th className="py-2 pr-3 font-medium">Reference</th>
                        <th className="py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.values.map((v) => (
                        <tr key={v.id} className="border-b border-border/50">
                          <td className="py-2 pr-3">{v.name}</td>
                          <td className="py-2 pr-3">{v.value} {v.unit}</td>
                          <td className="py-2 pr-3 text-muted-foreground">{v.refLow != null && v.refHigh != null ? `${v.refLow} – ${v.refHigh}` : "—"}</td>
                          <td className="py-2">{v.flag ? <Badge variant={v.flag === "NORMAL" ? "secondary" : "outline"} className="rounded-lg text-xs">{FLAG_LABEL[v.flag]}</Badge> : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {r.interpretation && <p className="text-sm text-muted-foreground">{r.interpretation}</p>}

              {r.files.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {r.files.map((f) => (
                    <FileDownloadButton key={f.id} fileId={f.id} fileName={f.fileName} />
                  ))}
                </div>
              )}

              {view && (
                <div className="space-y-1 rounded-lg bg-muted p-3 text-sm">
                  {view.title && <p className="font-medium">{view.title}</p>}
                  {asStrings(view.body).map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                  {view.next_steps && <p className="text-muted-foreground">{view.next_steps}</p>}
                  <p className="pt-1 text-xs text-muted-foreground">{view.disclaimer ?? "Reviewed by your doctor. This is not a diagnosis."}</p>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {patientRow && <InvestigationReportFolders patientId={patientRow.id} viewer="PATIENT" />}
    </div>
  );
}
