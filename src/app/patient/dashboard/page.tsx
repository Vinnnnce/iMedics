import { LocalGreeting } from "@/components/shared/local-greeting";
import { APPOINTMENT_MODE_LABEL } from "@/lib/appointment-labels";
import { findOpenCalls } from "@/lib/calls/open-calls";
import { OpenCallBanner } from "@/components/call/open-call-banner";
import Link from "next/link";
import { ArrowRight, Calendar, CalendarDays, FileText, Heart, Pill, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { formatClinicDateTime, formatDate } from "@/lib/format";
import { SuggestionsCard } from "@/components/shared/suggestions-card";
import { patientSuggestions } from "@/lib/suggestions";

export default async function PatientDashboard() {
  const user = await requirePageRole("PATIENT");

  const patient = await prisma.patient.findUnique({
    where: { userId: user.id },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      dateOfBirth: true,
      bloodGroup: true,
      gender: true,
    },
  });

  if (!patient) {
    return (
      <div className="p-6 text-center">
        <p className="text-muted-foreground">No patient record found. Please complete your profile.</p>
      </div>
    );
  }

  const now = new Date();
  // Fetch upcoming appointments
  const upcomingAppointments = await prisma.appointment.findMany({
    where: {
      patient: { userId: user.id, deletedAt: null },
      scheduledAt: { gte: now },
      status: { in: ["BOOKED", "CONFIRMED"] },
    },
    orderBy: { scheduledAt: "asc" },
    take: 3,
    include: {
      doctor: { select: { id: true, user: { select: { name: true } }, specialty: true } },
    },
  });

  // Fetch recent lab results
  const recentResults = await prisma.labResult.findMany({
    where: { patient: { userId: user.id, deletedAt: null }, status: { not: "REJECTED" } },
    orderBy: { testDate: "desc" },
    take: 3,
    include: {
      values: { take: 3 },
    },
  });

  // Fetch active prescriptions
  const activePrescriptions = await prisma.prescription.findMany({
    where: {
      patient: { userId: user.id, deletedAt: null },
      status: "ACTIVE",
    },
    orderBy: { issuedAt: "desc" },
    take: 3,
    include: {
      items: { select: { drugName: true, dose: true, frequency: true } },
    },
  });

  // Fetch active care cases
  const activeCases = await prisma.careCase.findMany({
    where: {
      patient: { userId: user.id, deletedAt: null },
      status: { notIn: ["CLOSED", "ARCHIVED"] },
    },
    orderBy: { createdAt: "desc" },
    take: 3,
    include: {
      primaryDoctor: { select: { user: { select: { name: true } } } },
    },
  });

  // Fetch medication reminders
  const medicationReminders = await prisma.medicationReminder.findMany({
    where: {
      patient: { userId: user.id, deletedAt: null },
      active: true,
    },
    take: 2,
  });

  // Fetch admissions
  const activeAdmission = await prisma.admission.findFirst({
    where: {
      patient: { userId: user.id, deletedAt: null },
      status: "ACTIVE",
    },
    select: {
      id: true,
      facility: { select: { laboratoryName: true } },
      ward: true,
      bed: true,
      admissionDate: true,
    },
  });

  // Fetch payment info for suggestions
  const [unpaidPayments, failedPayments, pendingResults, appointmentCount, prescriptionCount, resultCount, careTeamCount, recentConsultation] = await Promise.all([
    prisma.payment.count({
      where: { payeeId: user.id, status: "PENDING" },
    }),
    prisma.payment.count({
      where: { payeeId: user.id, status: "FAILED" },
    }),
    prisma.labResult.count({
      where: { patient: { userId: user.id, deletedAt: null }, status: "PENDING" },
    }),
    prisma.appointment.count({ where: { patient: { userId: user.id, deletedAt: null }, scheduledAt: { gte: now }, status: { in: ["BOOKED", "CONFIRMED"] } } }),
    prisma.prescription.count({ where: { patient: { userId: user.id, deletedAt: null }, status: "ACTIVE" } }),
    prisma.labResult.count({ where: { patient: { userId: user.id, deletedAt: null }, status: { not: "REJECTED" } } }),
    prisma.patientAssignment.count({ where: { patientId: patient.id, status: "ACTIVE" } }),
    prisma.consultation.findFirst({
      where: { patientId: patient.id, status: "FINALIZED" },
      orderBy: { finalizedAt: "desc" },
      select: { id: true, chiefComplaint: true, diagnosis: true, finalizedAt: true, doctor: { select: { user: { select: { name: true } } } } },
    }),
  ]);

  const suggestionItems = patientSuggestions({
    hasUpcomingAppointment: upcomingAppointments.length > 0,
    unpaidPayments,
    failedPayments,
    pendingResults,
    unreadMessages: 0,
    hasBloodGroup: Boolean(patient.bloodGroup),
  });

  const openCalls = await findOpenCalls({ patientId: patient.id });
  const unrated = await prisma.appointment.findFirst({
    where: { patientId: patient.id, status: "COMPLETED", doctor: { reviews: { none: { patientId: patient.id } } } },
    orderBy: { scheduledAt: "desc" },
    select: { id: true, doctor: { select: { user: { select: { name: true } } } } },
  });

  const summary = [
    { label: "Upcoming appointments", value: appointmentCount, note: upcomingAppointments[0] ? `Next visit · ${formatDate(upcomingAppointments[0].scheduledAt)}` : "No visits booked", icon: CalendarDays },
    { label: "Active prescriptions", value: prescriptionCount, note: "View and manage your medicines", icon: Pill },
    { label: "Lab results", value: resultCount, note: "Your available reports", icon: FileText },
    { label: "Your care team", value: careTeamCount, note: "Doctors currently in your care team", icon: Stethoscope },
  ];

  return (
    <div className="w-full space-y-5">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Patient workspace</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Health Overview</h1>
          <p className="mt-2 text-muted-foreground"><LocalGreeting name={patient.firstName} />. Your care, appointments and health records in one place.</p>
        </div>
        <Button asChild className="h-10 rounded-lg px-5">
          <Link href="/patient/find-care">Find care <ArrowRight className="ml-2 h-4 w-4" /></Link>
        </Button>
      </header>

      <OpenCallBanner isDoctor={false} calls={openCalls.map((a) => ({ id: a.id, scheduledAt: a.scheduledAt, withName: a.doctor.user.name ?? "your doctor" }))} />

      {unrated && (
        <p className="rounded-xl border border-border p-4 text-sm">
          How was your visit with {unrated.doctor.user.name ?? "your doctor"}?{" "}
          <Link href={`/patient/appointments#rate-${unrated.id}`} className="font-semibold text-primary underline">Rate your visit</Link>
        </p>
      )}

      <section aria-label="Health overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summary.map(({ label, value, note, icon: Icon }) => (
          <Card key={label} className="rounded-xl border-border/80 shadow-none">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-4">
                <p className="text-sm text-muted-foreground">{label}</p>
                <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-3 text-3xl font-semibold tracking-tight">{value}</p>
              <p className="mt-2 text-sm text-muted-foreground">{note}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      {activeAdmission && (
        <Card className="rounded-xl border-amber-200 bg-amber-50/70 shadow-none">
          <CardContent className="p-5">
            <p className="font-semibold text-amber-950">Currently admitted</p>
            <p className="mt-1 text-sm text-amber-900">
              {activeAdmission.facility?.laboratoryName} · {activeAdmission.ward}
              {activeAdmission.bed && ` · Bed ${activeAdmission.bed}`}
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.8fr)_minmax(300px,0.9fr)]">
        <div className="space-y-6">
          <Card className="rounded-xl border-border/80 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle className="text-xl">Your appointments</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">A little planning, better care.</p>
              </div>
              <Button asChild variant="ghost" size="sm" className="shrink-0 rounded-full">
                <Link href="/patient/appointments">View all <ArrowRight className="ml-1 h-4 w-4" /></Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {upcomingAppointments.length > 0 ? (
                <>
                  {upcomingAppointments.map((appointment, index) => (
                    <div
                      key={appointment.id}
                      className={`flex flex-col gap-4 rounded-lg p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${index === 0 ? "bg-muted/70" : "border border-border/70"}`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {index === 0 ? "Next visit" : "Upcoming visit"}
                        </p>
                        <p className="mt-2 font-semibold">{formatClinicDateTime(appointment.scheduledAt)}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {appointment.doctor?.user?.name || "Doctor"} · {appointment.doctor?.specialty || "Consultation"}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">{APPOINTMENT_MODE_LABEL[appointment.mode] ?? "Consultation"}</p>
                      </div>
                      {index === 0 && (
                        <Button asChild variant="outline" className="shrink-0 rounded-full">
                          <Link href="/patient/appointments">Manage booking</Link>
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              ) : (
                <div className="rounded-lg bg-muted/60 p-5">
                  <p className="font-medium">No upcoming appointments</p>
                  <p className="mt-1 text-sm text-muted-foreground">When you book a visit, it will appear here.</p>
                  <Button asChild variant="outline" className="mt-4 rounded-full">
                    <Link href="/patient/appointments">View appointments</Link>
                  </Button>
                </div>
              )}
              {recentConsultation && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <div>
                    <p className="text-xs font-medium uppercase text-muted-foreground">Recent consultation</p>
                    <p className="mt-1 text-sm font-medium">{recentConsultation.diagnosis || recentConsultation.chiefComplaint || "Consultation report"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{recentConsultation.doctor.user.name}{recentConsultation.finalizedAt ? ` · ${formatDate(recentConsultation.finalizedAt)}` : ""}</p>
                  </div>
                  <Button asChild variant="outline" size="sm" className="rounded-full">
                    <Link href={`/patient/consult/${recentConsultation.id}`}>View summary <ArrowRight className="ml-1 h-4 w-4" /></Link>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-xl border-border/80 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle className="text-xl">Latest results</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">Recent reports in your health record.</p>
              </div>
              <Button asChild variant="ghost" size="sm" className="shrink-0 rounded-full">
                <Link href="/patient/results">Open results <ArrowRight className="ml-1 h-4 w-4" /></Link>
              </Button>
            </CardHeader>
            <CardContent>
              {recentResults.length > 0 ? (
                <ul className="divide-y divide-border">
                  {recentResults.map((result) => (
                    <li key={result.id}>
                      <Link href={`/patient/results?result=${encodeURIComponent(result.id)}`} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium">{result.panelType}</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            Collected {formatDate(result.testDate)}
                            {result.values.length > 0 && ` · ${result.values.length} test values`}
                          </p>
                        </div>
                        <Badge variant={result.status === "VERIFIED" ? "success" : "secondary"}>{result.status}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">No lab results are available yet.</p>
              )}
            </CardContent>
          </Card>

          {activeCases.length > 0 && (
            <Card className="rounded-xl border-border/80 shadow-none">
              <CardHeader className="flex flex-row items-center justify-between gap-4">
                <CardTitle className="text-xl">Your care episodes</CardTitle>
                <Button asChild variant="ghost" size="sm" className="rounded-full">
                  <Link href="/patient/cases">View all <ArrowRight className="ml-1 h-4 w-4" /></Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {activeCases.map((caseItem) => (
                  <Link key={caseItem.id} href={`/patient/cases/${caseItem.id}`} className="flex items-center justify-between gap-4 rounded-lg bg-muted/60 p-4">
                    <div>
                      <p className="font-medium">{caseItem.type}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {caseItem.primaryDoctor?.user?.name ? `With ${caseItem.primaryDoctor.user.name} · ` : ""}{caseItem.caseNumber}
                      </p>
                    </div>
                    <Badge variant="secondary">{caseItem.status}</Badge>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-6">
          <Card className="rounded-xl border-border/80 shadow-none">
            <CardHeader>
              <CardTitle className="text-xl">Your health at a glance</CardTitle>
              <p className="text-sm text-muted-foreground">Health information on your record.</p>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg bg-muted/60 p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Blood type</p>
                <p className="mt-2 text-3xl font-semibold">{patient.bloodGroup || "Not recorded"}</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {patient.bloodGroup ? "Listed in your patient profile." : "Add this information to your health record if known."}
                </p>
              </div>
              <Button asChild variant="outline" className="mt-4 w-full rounded-full">
                <Link href="/patient/records">Manage health record</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="rounded-xl border-border/80 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <CardTitle className="text-xl">Active prescriptions</CardTitle>
              <Button asChild variant="ghost" size="sm" className="rounded-full">
                <Link href="/patient/prescriptions">View all <ArrowRight className="ml-1 h-4 w-4" /></Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {activePrescriptions.length > 0 ? (
                activePrescriptions.map((prescription) => (
                  <div key={prescription.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                    <p className="font-medium">
                      {prescription.items[0]?.drugName || "Prescription"}
                      {prescription.items.length > 1 && ` +${prescription.items.length - 1}`}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {prescription.items[0]?.dose && `${prescription.items[0].dose} · `}
                      {prescription.items[0]?.frequency || "As directed"}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No active prescriptions.</p>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-xl border-border/80 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <CardTitle className="text-xl">Medication reminders</CardTitle>
              <Button asChild variant="ghost" size="sm" className="rounded-full">
                <Link href="/patient/reminders" aria-label="Manage medication reminders"><ArrowRight className="h-4 w-4" /></Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {medicationReminders.length > 0 ? (
                medicationReminders.map((reminder) => (
                  <div key={reminder.id} className="rounded-lg bg-muted/60 p-4">
                    <p className="font-medium">{reminder.label}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{reminder.times?.join(", ") || "Set times"}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No active medication reminders.</p>
              )}
              <Button asChild variant="outline" className="w-full rounded-full">
                <Link href="/patient/reminders">Manage reminders</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="rounded-xl border-border/80 bg-muted/40 shadow-none">
            <CardContent className="p-5">
              <div className="flex items-center gap-2">
                <Heart className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <p className="font-semibold">Care, connected.</p>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">One secure workspace for your health information.</p>
              <Link href="/contact" className="mt-4 inline-flex items-center text-sm font-medium">
                Get support <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </CardContent>
          </Card>
        </aside>
      </div>

      <SuggestionsCard items={suggestionItems} />

      <section aria-label="Quick access" className="flex flex-wrap gap-3 border-t border-border pt-6">
        <Button asChild variant="outline" className="rounded-full"><Link href="/patient/appointments"><Calendar className="mr-2 h-4 w-4" />Appointments</Link></Button>
        <Button asChild variant="outline" className="rounded-full"><Link href="/patient/prescriptions"><Pill className="mr-2 h-4 w-4" />Prescriptions</Link></Button>
        <Button asChild variant="outline" className="rounded-full"><Link href="/patient/results"><FileText className="mr-2 h-4 w-4" />Results &amp; reports</Link></Button>
        <Button asChild variant="outline" className="rounded-full"><Link href="/patient/documents"><FileText className="mr-2 h-4 w-4" />Documents</Link></Button>
      </section>
    </div>
  );
}
