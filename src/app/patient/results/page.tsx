import Link from "next/link";
import { notFound } from "next/navigation";
import { InvestigationReportFolders } from "@/components/investigations/report-folders";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { FileDownloadButton } from "@/components/shared/file-download";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { aiAnalysisForViewer } from "@/lib/ai-view";
import { formatDate } from "@/lib/format";

const FLAG_LABEL: Record<string, string> = { NORMAL: "Normal", LOW: "Low", HIGH: "High", CRITICAL_LOW: "Very low", CRITICAL_HIGH: "Very high" };
const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export default async function PatientResultsPage({ searchParams }: { searchParams: Promise<{ result?: string | string[] }> }) {
  const user = await requirePageRole("PATIENT");
  const { result } = await searchParams;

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

  if (result !== undefined && (typeof result !== "string" || !results.some((r) => r.id === result))) notFound();
  const selected = result ? results.find((r) => r.id === result) : results[0];
  const summary = selected ? aiAnalysisForViewer(selected.aiAnalysis, "PATIENT") : null;
  const view = (summary && "patientView" in summary ? summary.patientView : null) as { title?: string; body?: unknown; next_steps?: string; disclaimer?: string } | null;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Patient workspace <span aria-hidden="true">/</span> Results &amp; reports</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">Results &amp; reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your results, securely stored. Please discuss them with your doctor.</p>
        </div>
        <Link href="/patient/imaging" className={buttonVariants({ variant: "outline", className: "h-10 rounded-full" })}>Scans</Link>
        <Link href="/patient/lab-results/upload" className={buttonVariants({ className: "h-10 rounded-full" })}>
          Upload laboratory report
        </Link>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(14rem,0.8fr)_minmax(0,2fr)]">
        <section aria-labelledby="your-reports" className="rounded-xl border border-border/80 bg-card p-4">
          <h2 id="your-reports" className="text-base font-semibold">Your reports</h2>
          <p className="mt-1 text-xs text-muted-foreground">Most recent {results.length} {results.length === 1 ? "result" : "results"}</p>
          {results.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">You have no lab results yet.</p>
          ) : (
            <ul className="mt-3 space-y-1">
              {results.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/patient/results?result=${encodeURIComponent(r.id)}`}
                    aria-current={selected?.id === r.id ? "true" : undefined}
                    className={`block rounded-lg border p-3 text-sm transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${selected?.id === r.id ? "border-border bg-muted" : "border-transparent"}`}
                  >
                    <span className="block font-medium">{r.panelType}</span>
                    {r.analysisCategoryName && <span className="mt-1 block text-xs text-muted-foreground">{r.analysisCategoryName}</span>}
                    <span className="mt-1 block text-xs text-muted-foreground">{formatDate(r.testDate)}{r.labName ? ` · ${r.labName}` : ""}</span>
                    <span className="mt-2 block text-xs text-muted-foreground">{r.status === "VERIFIED" ? "Verified" : r.status === "PENDING" ? "Awaiting verification" : "Processing"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 border-t pt-4">
            <p className="text-xs font-semibold">Your records stay private</p>
            <p className="mt-2 text-xs text-muted-foreground">Manage who can access your records in your sharing preferences.</p>
            <Link href="/patient/records" className="mt-3 inline-block text-xs font-medium underline-offset-4 hover:underline">Manage health records →</Link>
          </div>
        </section>

        {selected ? (
          <section aria-labelledby="selected-report" className="min-w-0 rounded-xl border border-border/80 bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 id="selected-report" className="text-lg font-semibold">{selected.panelType}</h2>
                {selected.analysisCategoryName && <p className="mt-1 text-xs text-muted-foreground">{selected.analysisCategoryName}</p>}
                {selected.labName && <p className="mt-1 text-sm text-muted-foreground">{selected.labName}</p>}
              </div>
              <Badge variant="outline" className="rounded-full text-xs">
                {selected.status === "VERIFIED" ? "Verified" : selected.status === "PENDING" ? "Patient-submitted · awaiting verification" : "Processing"}
              </Badge>
            </div>

            <div className="mt-4 rounded-lg bg-muted/60 p-3 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Test date</p>
              <p className="mt-1 font-medium">{formatDate(selected.testDate)}</p>
            </div>

            {selected.values.length > 0 && (
              <div className="mt-5">
                <h3 className="text-sm font-semibold">Test results</h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/60 text-left text-xs text-muted-foreground">
                        <th className="p-2 font-medium">Test</th>
                        <th className="p-2 font-medium">Result</th>
                        <th className="p-2 font-medium">Reference</th>
                        <th className="p-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.values.map((v) => (
                        <tr key={v.id} className="border-b border-border/50">
                          <td className="p-2">{v.name}</td>
                          <td className="p-2">{v.value} {v.unit}</td>
                          <td className="p-2 text-muted-foreground">{v.refLow != null && v.refHigh != null ? `${v.refLow} – ${v.refHigh}` : "—"}</td>
                          <td className="p-2">{v.flag ? <Badge variant={v.flag === "NORMAL" ? "secondary" : "outline"} className="rounded-lg text-xs">{FLAG_LABEL[v.flag]}</Badge> : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selected.interpretation && <p className="mt-4 text-sm text-muted-foreground">{selected.interpretation}</p>}
            {view && (
              <div className="mt-4 space-y-1 rounded-lg bg-muted p-3 text-sm">
                {view.title && <p className="font-medium">{view.title}</p>}
                {asStrings(view.body).map((line, i) => <p key={i}>{line}</p>)}
                {view.next_steps && <p className="text-muted-foreground">{view.next_steps}</p>}
                <p className="pt-1 text-xs text-muted-foreground">{view.disclaimer ?? "Reviewed by your doctor. This is not a diagnosis."}</p>
              </div>
            )}
            {selected.files.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
                {selected.files.map((f) => <FileDownloadButton key={f.id} fileId={f.id} fileName={f.fileName} />)}
              </div>
            )}
          </section>
        ) : (
          <div className="rounded-xl border border-border/80 bg-card p-5 text-sm text-muted-foreground">Your results will appear here when available.</div>
        )}
      </div>

      {patientRow && <InvestigationReportFolders patientId={patientRow.id} viewer="PATIENT" />}
    </div>
  );
}
