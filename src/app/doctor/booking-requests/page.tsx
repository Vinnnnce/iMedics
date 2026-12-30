import { Calendar, CalendarCheck, CalendarClock } from "lucide-react";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { AppointmentActions } from "@/components/shared/appointment-actions";
import { ReschedulePanel } from "@/components/shared/reschedule-panel";
import { clinicToday } from "@/lib/clinic-time";
import { prisma } from "@/lib/prisma";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";
import { formatClinicDateTime } from "@/lib/format";
import { visibleToDoctor } from "@/lib/booking";
import { callBlockReason } from "@/lib/calls/rules";
import { formatMoney } from "@/lib/money";
import Link from "next/link";
import { buildClinicalWorkspaceHref } from "@/lib/clinical-workspace";
import { buttonVariants } from "@/components/ui/button";

const MODE_LABEL = { VIDEO: "Video", CHAT: "Chat", IN_PERSON: "In person" } as const;

export default async function DoctorBookingRequestsPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();

  const appointments = await prisma.appointment.findMany({
    where: { AND: [{ doctorId: doctor.id, status: { in: ["BOOKED", "CONFIRMED"] }, scheduledAt: { gte: new Date() } }, visibleToDoctor] },
    orderBy: { scheduledAt: "asc" },
    take: 100,
    include: { patient: { select: { firstName: true, lastName: true, caseNumber: true } } },
  });

  // Calls open now. Looked up separately because the lists below hide appointments once they start.
  const now = new Date();
  const nearby = await prisma.appointment.findMany({
    where: { AND: [{ doctorId: doctor.id, mode: "VIDEO", status: { in: ["CONFIRMED", "IN_PROGRESS"] }, scheduledAt: { gte: new Date(now.getTime() - 12 * 60 * 60_000), lte: new Date(now.getTime() + 60 * 60_000) } }, visibleToDoctor] },
    orderBy: { scheduledAt: "asc" },
    include: { patient: { select: { firstName: true, lastName: true } }, payment: { select: { status: true } } },
  });
  const liveCalls = nearby.filter((a) => callBlockReason(a, now) === null);

  const requests = appointments.filter((a) => a.status === "BOOKED");
  const confirmed = appointments.filter((a) => a.status === "CONFIRMED");

  const renderCard = (a: (typeof appointments)[number], actions: React.ReactNode) => (
    <Card key={a.id} className="beeline-card">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Calendar className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold">
                  {a.patient.firstName} {a.patient.lastName}
                </p>
                <Badge variant="outline" className="rounded-lg text-xs">
                  {MODE_LABEL[a.mode]}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">{formatClinicDateTime(a.scheduledAt)}</p>
              <p className="text-xs text-muted-foreground">
                {Number(a.feeAmount) > 0 ? `${a.feeKind === "FOLLOW_UP" ? "Follow-up" : "Consultation"} · ${formatMoney(a.feeAmount.toString(), a.feeCurrency)} paid` : "No fee"}
              </p>
              {a.reason && <p className="mt-1 text-xs text-muted-foreground">Reason: {a.reason}</p>}
            </div>
          </div>
          <div className="w-full md:w-auto">{actions}</div>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <CalendarClock className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">Booking Requests</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Review upcoming appointments. Accepting a request also admits the patient to your care, so you can see their record.
          </p>
        </div>
      </div>

      {liveCalls.length > 0 && (
        <section aria-labelledby="live-calls" className="space-y-2">
          <h2 id="live-calls" className="text-base font-semibold">Calls open now</h2>
          {liveCalls.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-4">
              <p className="text-sm">{a.patient.firstName} {a.patient.lastName} · {formatClinicDateTime(a.scheduledAt)}</p>
              <Link href={`/doctor/booking-requests/${a.id}/call`} className={buttonVariants({ size: "sm" })}>Join call</Link>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Awaiting your reply</h2>
          <Badge variant="outline" className="rounded-lg">{requests.length}</Badge>
        </div>
        {requests.length === 0 && (
          <Card className="beeline-card border-dashed">
            <CardContent className="flex items-center gap-3 p-4 sm:p-5">
              <CalendarClock className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">No pending requests. New booking requests will appear here.</p>
            </CardContent>
          </Card>
        )}
        {requests.map((a) =>
          renderCard(
            a,
            <AppointmentActions
              appointmentId={a.id}
              actions={[
                { label: "Accept", status: "CONFIRMED", primary: true },
                { label: "Decline", status: "CANCELLED" },
              ]}
            />,
          ),
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <CalendarCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Confirmed</h2>
          <Badge variant="outline" className="rounded-lg">{confirmed.length}</Badge>
        </div>
        {confirmed.length === 0 && (
          <Card className="beeline-card border-dashed">
            <CardContent className="flex items-center gap-3 p-4 sm:p-5">
              <CalendarCheck className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">No confirmed appointments yet.</p>
            </CardContent>
          </Card>
        )}
        {confirmed.map((a) =>
          renderCard(
            a,
            <div className="flex flex-wrap items-start justify-end gap-2">
              <Link
                href={buildClinicalWorkspaceHref(a.patientId, a.id)}
                className={buttonVariants({ size: "sm", className: "rounded-lg" })}
              >
                Open workspace
              </Link>
              <ReschedulePanel appointmentId={a.id} doctorId={doctor.id} today={clinicToday()} />
              <AppointmentActions appointmentId={a.id} actions={[{ label: "Cancel", status: "CANCELLED" }]} />
            </div>,
          ),
        )}
      </section>
    </div>
  );
}
