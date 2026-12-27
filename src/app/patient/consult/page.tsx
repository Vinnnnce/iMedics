import { ArrowRight, Download, MapPin, MessageCircle, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { ChatPanel } from "@/components/shared/chat-panel";
import { prisma } from "@/lib/prisma";
import { getPatientProfile, requirePageRole } from "@/lib/guards";
import { notFound } from "next/navigation";
import Link from "next/link";

export default async function PatientConsultPage() {
  const user = await requirePageRole("PATIENT");
  const patient = await getPatientProfile(user.id);
  if (!patient) notFound();

  const careTeam = await prisma.patientAssignment.findMany({ take: 100,
    where: { patientId: patient.id, status: "ACTIVE" },
    include: { doctor: { select: { id: true, user: { select: { name: true } } } } },
  });

  const reports = await prisma.consultation.findMany({
    where: { patientId: patient.id, status: "FINALIZED" },
    orderBy: { finalizedAt: "desc" },
    take: 20,
    select: {
      id: true, finalizedAt: true, revision: true, amendedAt: true, diagnosis: true, chiefComplaint: true,
      doctor: { select: { user: { select: { name: true } } } },
    },
  });

  return (
    <div className="w-full space-y-5">
      <header className="space-y-1">
        <p className="text-xs text-muted-foreground">Patient workspace <span aria-hidden="true">/</span> Consultation</p>
        <h1 className="text-xl font-semibold tracking-tight">Consultations</h1>
        <p className="text-sm text-muted-foreground">Choose how you would like to meet with a doctor.</p>
      </header>

      <section aria-label="Consultation options" className="grid gap-3 md:grid-cols-3">
        {[
          { mode: "CHAT", title: "Chat", description: "Consult with your doctor by secure messaging.", Icon: MessageCircle },
          { mode: "VIDEO", title: "Call / Video", description: "Meet your doctor remotely by call or video.", Icon: Video },
          { mode: "IN_PERSON", title: "In Person", description: "Book a face-to-face appointment with a doctor.", Icon: MapPin },
        ].map(({ mode, title, description, Icon }) => (
          <Link
            key={mode}
            href={`/doctors?mode=${mode}`}
            className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Card className="h-full rounded-xl border-border/80 shadow-none transition-colors hover:bg-muted/40">
              <CardContent className="flex h-full items-start gap-3 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{description}</span>
                  <span className="mt-3 inline-flex items-center text-xs font-medium">
                    Find a doctor <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </section>

      <p className="rounded-xl border border-border/80 bg-muted/40 p-4 text-sm text-muted-foreground">
        Chat is for non-urgent questions. If you think you are having a medical emergency, contact your local emergency services.
      </p>

      <section aria-labelledby="reports-heading" className="space-y-3">
        <h2 id="reports-heading" className="text-base font-semibold">Consultation reports</h2>
        {reports.length === 0 && <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No consultation reports yet. Your doctors&apos; finalized reports appear here.</p>}
        {reports.map((r) => (
          <Card key={r.id} className="rounded-xl border-border/80 shadow-none" data-testid={`row-report-${r.id}`}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{r.diagnosis || r.chiefComplaint || "Consultation report"}</p>
                <p className="text-xs text-muted-foreground">
                  {r.doctor.user.name} · {r.finalizedAt ? formatDate(r.finalizedAt) : ""}
                </p>
                {r.revision > 1 && r.amendedAt && (
                  <Badge variant="outline" className="mt-1 rounded-lg text-xs">Amended {formatDate(r.amendedAt)}</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/patient/consult/${r.id}`} className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-xs font-medium hover:bg-accent">View summary</Link>
                <a
                  href={`/api/consultations/${r.id}/pdf`}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-border px-3 text-xs font-medium hover:bg-accent"
                  aria-label={`Download PDF of the report from ${r.doctor.user.name}`}
                >
                  <Download className="h-4 w-4" aria-hidden="true" /> Download PDF
                </a>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section aria-labelledby="messages-heading" className="space-y-3">
        <h2 id="messages-heading" className="text-base font-semibold">Care team messages</h2>
        <ChatPanel startKey="doctorId" contacts={careTeam.map((c) => ({ id: c.doctor.id, name: c.doctor.user.name }))} />
      </section>
    </div>
  );
}
