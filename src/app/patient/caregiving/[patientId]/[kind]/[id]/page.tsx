import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { requirePageRole } from "@/lib/guards";
import { formatDate } from "@/lib/format";
import { caregiverRecordDetail } from "@/lib/caregiver/service";

type Row = { name: string; value: string; unit: string | null; refLow: number | null; refHigh: number | null; flag: string | null };
type Item = { drugName: string; strength: string | null; formulation: string | null; dose: string | null; route: string | null; frequency: string | null; frequencyText: string | null; duration: string | null };

/** One shared record, read-only, showing only what the patient themselves is shown for it. */
export default async function SharedRecordDetailPage({ params }: { params: Promise<{ patientId: string; kind: string; id: string }> }) {
  const user = await requirePageRole("PATIENT");
  const { patientId, kind, id } = await params;
  if (kind !== "lab" && kind !== "consultation" && kind !== "prescription") notFound();
  let d: Awaited<ReturnType<typeof caregiverRecordDetail>>;
  try {
    d = await caregiverRecordDetail(user, patientId, kind, id);
  } catch {
    notFound();
  }
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-4 sm:p-6">
      <div>
        <Link href={`/patient/caregiving/${patientId}`} className="text-xs text-muted-foreground hover:underline">← Back to shared record</Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{String(d.title)}</h1>
        <p className="mt-2 text-muted-foreground">{[text(d.doctor) ?? text(d.source), d.date ? formatDate(d.date as Date) : null].filter(Boolean).join(" · ")}</p>
      </div>

      {kind === "lab" && (
        <Card className="rounded-3xl border-border/80 shadow-none"><CardContent className="overflow-x-auto p-5">
          <table className="w-full min-w-[28rem] text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Test</th><th className="py-2 font-medium">Result</th><th className="py-2 font-medium">Normal range</th></tr></thead>
            <tbody>
              {(d.values as Row[]).map((v) => (
                <tr key={v.name} className="border-b last:border-0">
                  <td className="py-2">{v.name}</td>
                  <td className="py-2">{v.value}{v.unit ? ` ${v.unit}` : ""}{v.flag && v.flag !== "NORMAL" ? <span className="ml-2 text-xs font-medium text-amber-700">{v.flag}</span> : null}</td>
                  <td className="py-2 text-muted-foreground">{v.refLow != null && v.refHigh != null ? `${v.refLow} to ${v.refHigh}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>
      )}

      {kind === "consultation" && (
        <Card className="rounded-3xl border-border/80 shadow-none"><CardContent className="space-y-3 p-5 text-sm">
          {text(d.diagnosis) && <p><span className="font-medium">Diagnosis: </span>{text(d.diagnosis)}</p>}
          {text(d.plan) && <p><span className="font-medium">Plan: </span>{text(d.plan)}</p>}
          {text(d.advice) && <p><span className="font-medium">Advice: </span>{text(d.advice)}</p>}
          {!text(d.diagnosis) && !text(d.plan) && !text(d.advice) && <p className="text-muted-foreground">No further details have been released.</p>}
        </CardContent></Card>
      )}

      {kind === "prescription" && (
        <div className="space-y-2">
          {(d.items as Item[]).map((i) => (
            <Card key={i.drugName} className="rounded-3xl border-border/80 shadow-none"><CardContent className="p-5 text-sm">
              <p className="font-medium">{i.drugName}{i.strength ? ` ${i.strength}` : ""}{i.formulation ? ` (${i.formulation})` : ""}</p>
              <p className="text-xs text-muted-foreground">{[i.dose, i.route, i.frequencyText ?? i.frequency, i.duration ? `for ${i.duration}` : null].filter(Boolean).join(" · ")}</p>
            </CardContent></Card>
          ))}
          {text(d.notes) && <p className="text-sm text-muted-foreground">{text(d.notes)}</p>}
        </div>
      )}
    </div>
  );
}
