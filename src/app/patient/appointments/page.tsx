import Link from "next/link";
import { Calendar } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AppointmentActions } from "@/components/shared/appointment-actions";
import { ProgressSteps } from "@/components/appointments/progress-steps";
import { ReviewForm } from "@/components/shared/doctor-feedback";
import { appointmentProgress } from "@/lib/appointment-progress";
import { callWindow } from "@/lib/calls/rules";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { PaymentStatusBadge } from "@/components/shared/payment-status-badge";
import { ReschedulePanel } from "@/components/shared/reschedule-panel";
import { formatClinicDateTime } from "@/lib/format";
import { clinicToday } from "@/lib/clinic-time";
import { formatMoney } from "@/lib/money";
import { isPayable } from "@/lib/payments/shape";

const MODE_LABEL = { VIDEO: "Call / Video", CHAT: "Chat", IN_PERSON: "In person" } as const;
const STATUS_LABEL = {
  BOOKED: "Awaiting doctor",
  CONFIRMED: "Confirmed",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "Missed",
} as const;

export default async function PatientAppointmentsPage() {
  const user = await requirePageRole("PATIENT");

  const appointments = await prisma.appointment.findMany({
    where: { patient: { userId: user.id, deletedAt: null } },
    orderBy: { scheduledAt: "desc" },
    take: 100,
    include: {
      doctor: { select: { id: true, specialty: true, user: { select: { name: true } } } },
      payment: { select: { id: true, status: true, expiresAt: true } },
    },
  });
  const waitlists = await prisma.appointmentWaitlist.findMany({
    where: { patient: { userId: user.id, deletedAt: null }, status: { in: ["WAITING", "OFFERED"] } },
    orderBy: { earliestAt: "asc" },
    take: 50,
    include: { doctor: { select: { id: true, specialty: true, user: { select: { name: true } } } } },
  });

  const reviewed = await prisma.doctorReview.findMany({
    where: { patient: { userId: user.id }, doctorId: { in: appointments.map((a) => a.doctor.id) } },
    select: { doctorId: true },
  });
  // One review per doctor, so prompt only on their latest completed visit (the list is newest first).
  const awaitingRating = new Map<string, string>();
  const done = new Set(reviewed.map((r) => r.doctorId));
  for (const a of appointments) {
    if (a.status === "COMPLETED" && !done.has(a.doctor.id) && !awaitingRating.has(a.doctor.id)) awaitingRating.set(a.doctor.id, a.id);
  }
  const toRate = new Set(awaitingRating.values());

  const now = new Date();
  const isUpcoming = (a: (typeof appointments)[number]) => (a.status === "BOOKED" || a.status === "CONFIRMED") && a.scheduledAt >= now;
  const upcoming = appointments.filter(isUpcoming).reverse();
  const past = appointments.filter((a) => !isUpcoming(a));

  const row = (a: (typeof appointments)[number], cancellable: boolean) => (
    <Card key={a.id} className="rounded-xl border-border/80 shadow-none">
      <CardContent className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
            <Calendar className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/doctors/${a.doctor.id}`} className="text-sm font-semibold hover:underline">
                {a.doctor.user.name}
              </Link>
              <Badge variant="outline" className="rounded-lg text-xs">{MODE_LABEL[a.mode]}</Badge>
              <Badge variant="secondary" className="rounded-lg text-xs">{STATUS_LABEL[a.status]}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">{formatClinicDateTime(a.scheduledAt)}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                {a.feeKind === "FOLLOW_UP" ? "Follow-up · " : ""}
                {Number(a.feeAmount) > 0 ? formatMoney(a.feeAmount.toString(), a.feeCurrency) : "Free"}
              </span>
              {a.payment && <PaymentStatusBadge status={a.payment.status} />}
            </div>
            {a.reason && <p className="mt-1 text-xs text-muted-foreground">Reason: {a.reason}</p>}
            {cancellable && <div className="mt-2"><ProgressSteps steps={appointmentProgress(a) ?? []} /></div>}
          </div>
        </div>
        {a.mode === "VIDEO" && (a.status === "CONFIRMED" || a.status === "IN_PROGRESS") && now <= callWindow(a).closesAt && (
          <Link href={`/patient/appointments/${a.id}/call`} className={buttonVariants({ size: "sm", className: "rounded-lg" })}>Join call</Link>
        )}
        {cancellable && (
          <div className="flex flex-col items-start gap-2 sm:items-end">
            {a.payment && isPayable(a.payment) && (
              <Link href={`/payments/${a.payment.id}`} className={buttonVariants({ size: "sm", className: "rounded-lg" })}>Pay now</Link>
            )}
            <div className="flex flex-wrap items-start gap-2 sm:justify-end">
              <ReschedulePanel appointmentId={a.id} doctorId={a.doctor.id} today={clinicToday()} />
              <AppointmentActions appointmentId={a.id} actions={[{ label: "Cancel", status: "CANCELLED" }]} />
            </div>
          </div>
        )}
      </CardContent>
      {toRate.has(a.id) && (
        <div id={`rate-${a.id}`} className="scroll-mt-20 px-4 pb-4">
          <ReviewForm doctorId={a.doctor.id} title={`How was your visit with ${a.doctor.user.name ?? "your doctor"}?`} />
        </div>
      )}
    </Card>
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <header className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs text-muted-foreground">Patient workspace <span aria-hidden="true">/</span> Appointments</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">My appointments</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your bookings and past visits</p>
        </div>
        <Link href="/doctors" className={buttonVariants({ className: "h-10 rounded-lg px-4" })}>Book an appointment</Link>
      </header>

      {waitlists.length > 0 && (
        <section className="space-y-3" aria-labelledby="waitlist-heading">
          <h2 id="waitlist-heading" className="text-base font-semibold">Waitlist requests ({waitlists.length})</h2>
          {waitlists.map((entry) => (
            <Card key={entry.id} className="rounded-xl border-border/80 shadow-none">
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold">{entry.doctor.user.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.status === "OFFERED" && entry.offeredSlotAt
                      ? `Offer: ${formatClinicDateTime(entry.offeredSlotAt)}`
                      : `Preferred: ${formatClinicDateTime(entry.earliestAt)} – ${formatClinicDateTime(entry.latestAt)}`}
                  </p>
                  {entry.reason && <p className="mt-1 text-xs text-muted-foreground">Reason: {entry.reason}</p>}
                </div>
                <Badge variant="secondary" className="w-fit rounded-lg text-xs">
                  {entry.status === "OFFERED" ? "Slot offered" : "Waiting"}
                </Badge>
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Upcoming ({upcoming.length})</h2>
        {upcoming.length === 0 && <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No upcoming appointments.</p>}
        {upcoming.map((a) => row(a, true))}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Past ({past.length})</h2>
        {past.length === 0 && <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Nothing here yet.</p>}
        {past.map((a) => row(a, false))}
      </section>
    </div>
  );
}
