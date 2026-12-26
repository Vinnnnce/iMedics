import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requirePageRole } from "@/lib/guards";
import { formatDate } from "@/lib/format";
import { caregiverCaseFile } from "@/lib/caregiver/service";
import { scopeLabel } from "@/lib/caregiver/labels";
import { OpenSharedFile } from "@/components/caregiver/open-shared-file";

/**
 * A relative's released record, limited to the sections they chose to share. The service re-checks the grant
 * (accepted, unexpired, unrevoked) on every load; anything else is simply "not found".
 */
export default async function SharedRecordPage({ params }: { params: Promise<{ patientId: string }> }) {
  const user = await requirePageRole("PATIENT");
  const { patientId } = await params;
  let view: Awaited<ReturnType<typeof caregiverCaseFile>>;
  try {
    view = await caregiverCaseFile(user, patientId);
  } catch {
    notFound();
  }

  const bySection = Map.groupBy(view.entries, (e): string => e.section);

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{view.patient.firstName} {view.patient.lastName}</h1>
        <p className="mt-2 text-muted-foreground">
          Shared with you until {formatDate(view.expiresAt)}. You can see: {view.sharedSections.map(scopeLabel).join(", ")}.
        </p>
      </div>

      {view.entries.length === 0 && <p className="rounded-3xl border border-dashed p-6 text-sm text-muted-foreground">Nothing has been released in the sections shared with you yet.</p>}

      {view.sharedSections.filter((s) => bySection.has(s)).map((section) => (
        <section key={section} className="space-y-2" aria-labelledby={`s-${section}`}>
          <h2 id={`s-${section}`} className="text-lg font-semibold">{scopeLabel(section)}</h2>
          {bySection.get(section)!.map((e) => (
            <Card key={`${e.kind}-${e.id}`} className="rounded-3xl border-border/80 shadow-none">
              <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{e.title}</p>
                  <p className="text-xs text-muted-foreground">{[e.author, e.department, formatDate(e.date)].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="rounded-lg">{e.statusLabel}</Badge>
                  {e.opens === "pdf" && (
                    <a href={`/api/caregiver/patients/${patientId}/documents/${e.id}/pdf`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                      Open PDF
                    </a>
                  )}
                  {e.opens === "file" && <OpenSharedFile patientId={patientId} mediaId={e.id} />}
                  {e.opens === "detail" && (
                    <a href={`/patient/caregiving/${patientId}/${e.kind}/${e.id}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">View</a>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </section>
      ))}
    </div>
  );
}
