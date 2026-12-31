import { LocalGreeting } from "@/components/shared/local-greeting";
import { APPOINTMENT_MODE_LABEL } from "@/lib/appointment-labels";
import { callBlockReason } from "@/lib/calls/rules";
import { findOpenCalls } from "@/lib/calls/open-calls";
import { OpenCallBanner } from "@/components/call/open-call-banner";
import Link from "next/link";
import {
  Calendar, ClipboardList, FlaskConical, Users, Sparkles, MessageSquare, Building2, BadgeCheck,
  Bell, FileText, Stethoscope, ClipboardCheck, Star, AlertCircle, Briefcase, Award,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/prisma";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";
import { clinicInstant, clinicToday } from "@/lib/clinic-time";
import { countPendingReview } from "@/lib/data/ai-review";
import { buildClinicalWorkspaceHref } from "@/lib/clinical-workspace";
import { visibleToDoctor } from "@/lib/booking";
import { formatClinicDateTime, formatDate, formatDoctorDateTime } from "@/lib/format";
import { notFound } from "next/navigation";
import { NotificationsCard } from "@/components/shared/notifications-card";
import { SuggestionsCard } from "@/components/shared/suggestions-card";
import { doctorSuggestions } from "@/lib/suggestions";
import { loadWorkspace } from "@/lib/workspace/data";
import { listUnreadNotifications } from "@/lib/data/notifications";
import { ProfileCompletenessCard } from "@/components/shared/profile-completeness-card";
import { doctorCompleteness } from "@/lib/profile-completeness";

export default async function DoctorDashboardPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();

  // Extract clean serializable data to avoid Prisma method serialization issues
  const doctorData = {
    specialty: doctor.specialty,
    ratingAvg: doctor.ratingAvg,
    ratingCount: doctor.ratingCount,
    verificationStatus: doctor.verificationStatus,
    licenseVerification: doctor.licenseVerification,
    licenseExpiry: doctor.licenseExpiry?.toISOString() || null,
    biography: doctor.biography,
    education: doctor.education,
    languages: doctor.languages,
    location: doctor.location,
    consultationFee: doctor.consultationFee,
  };

  const today = clinicToday();
  const dayStart = clinicInstant(today, 0);
  const dayEnd = clinicInstant(today, 24 * 60);

  const [
    pendingBookings, activePatients, consultationsToday, aiToReview, upcoming, notifications,
    workspace, scheduleCount, portfolioCount,
    todaysAppointments, recentConsultations, draftConsultations, openCriticalAlerts, followUps,
    recentLabResults, pendingLabResults, recentPrescriptions, totalConsultations, doctorServices, myPatients,
  ] = await Promise.all([
    prisma.appointment.count({ where: { AND: [{ doctorId: doctor.id, status: "BOOKED", scheduledAt: { gte: new Date() } }, visibleToDoctor] } }),
    prisma.patientAssignment.count({ where: { doctorId: doctor.id, status: "ACTIVE", patient: { deletedAt: null } } }),
    prisma.consultation.count({ where: { doctorId: doctor.id, createdAt: { gte: dayStart, lt: dayEnd } } }),
    countPendingReview(user),
    prisma.appointment.findMany({
      where: { AND: [{ doctorId: doctor.id, status: { in: ["BOOKED", "CONFIRMED"] }, scheduledAt: { gte: new Date() } }, visibleToDoctor] },
      orderBy: { scheduledAt: "asc" },
      take: 5,
      include: { patient: { select: { id: true, firstName: true, lastName: true } } },
    }),
    listUnreadNotifications(user.id),
    loadWorkspace(user),
    prisma.doctorSchedule.count({ where: { doctorId: doctor.id } }),
    prisma.doctorPortfolioItem.count({ where: { doctorId: doctor.id } }),
    // Today's schedule — booked or confirmed appointments later today.
    prisma.appointment.findMany({
      where: { AND: [{ doctorId: doctor.id, status: { in: ["BOOKED", "CONFIRMED", "IN_PROGRESS"] }, scheduledAt: { gte: dayStart, lt: dayEnd } }, visibleToDoctor] },
      orderBy: { scheduledAt: "asc" },
      take: 6,
      include: { patient: { select: { id: true, firstName: true, lastName: true } }, payment: { select: { status: true } } },
    }),
    // Recent consultations for the doctor's record overview.
    prisma.consultation.findMany({
      where: { doctorId: doctor.id },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { patient: { select: { id: true, firstName: true, lastName: true } } },
    }),
    // Draft consultations still awaiting the doctor's finalisation.
    prisma.consultation.count({ where: { doctorId: doctor.id, status: "DRAFT" } }),
    // Critical result alerts sent to this doctor and not yet acknowledged.
    prisma.criticalResultAlert.count({
      where: { notifiedUserId: user.id, status: { in: ["SENT", "ESCALATED"] } },
    }),
    // Follow-ups: consultations whose recorded follow-up date is due or overdue.
    prisma.consultation.findMany({
      where: { doctorId: doctor.id, followUpDate: { lte: dayEnd, not: null } },
      orderBy: { followUpDate: "asc" },
      take: 5,
      include: { patient: { select: { id: true, firstName: true, lastName: true } } },
    }),
    // Recent patient activity: newest results for this doctor's assigned patients.
    prisma.labResult.findMany({
      where: { patient: { deletedAt: null, assignments: { some: { doctorId: doctor.id, status: "ACTIVE" } } } },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { patient: { select: { id: true, firstName: true, lastName: true } } },
    }),
    prisma.labResult.findMany({
      where: {
        status: "PENDING",
        patient: { deletedAt: null, assignments: { some: { doctorId: doctor.id, status: "ACTIVE" } } },
      },
      orderBy: { createdAt: "asc" },
      take: 3,
      include: { patient: { select: { id: true, firstName: true, lastName: true } } },
    }),
    // Recent prescriptions issued by this doctor.
    prisma.prescription.findMany({
      where: { doctorId: doctor.id },
      orderBy: { issuedAt: "desc" },
      take: 5,
      include: { patient: { select: { id: true, firstName: true, lastName: true } } },
    }),
    // Total consultations for statistics
    prisma.consultation.count({ where: { doctorId: doctor.id } }),
    // Doctor services offered
    prisma.doctorService.findMany({
      where: { doctorId: doctor.id, isActive: true },
      select: { id: true, name: true, price: true },
      take: 3,
    }),
    prisma.patientAssignment.findMany({
      where: { doctorId: doctor.id, status: "ACTIVE", patient: { deletedAt: null } },
      orderBy: { admittedAt: "desc" },
      take: 5,
      select: { patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true } } },
    }),
  ]);

  const completeness = doctorCompleteness({
    avatarUrl: user.avatarUrl,
    specialty: doctorData.specialty,
    biography: doctorData.biography,
    education: doctorData.education,
    languages: doctorData.languages,
    location: doctorData.location,
    consultationFee: doctorData.consultationFee,
    scheduleCount,
    portfolioCount,
  });

  const suggestionItems = doctorSuggestions({
    pendingBookings,
    activePatients,
    aiToReview,
    subscriptionActive: workspace.subscription.toLowerCase().includes("active"),
  });

  // eslint-disable-next-line react-hooks/purity
  const licenseExpiringThreshold = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  const isLicenseExpiringSOon = doctorData.licenseExpiry && new Date(doctorData.licenseExpiry) < licenseExpiringThreshold;

  const stats = [
    { label: "Booking requests", value: pendingBookings, icon: Calendar, href: "/doctor/booking-requests" },
    { label: "Active patients", value: activePatients, icon: Users, href: "/doctor/patients" },
    { label: "AI results to review", value: aiToReview, icon: FlaskConical, href: "/doctor/ai-tools" },
    { label: "Consultations today", value: consultationsToday, icon: ClipboardList, href: "/doctor/consultations" },
  ];

  // Pending clinical tasks: everything that waits on the doctor's action.
  const clinicalTasks = [
    { label: "Draft consultations to finalise", value: draftConsultations, href: "/doctor/consultations", icon: ClipboardCheck },
    { label: "Critical alerts to acknowledge", value: openCriticalAlerts, href: "/doctor/lab-requests", icon: Bell },
    { label: "AI analyses to review", value: aiToReview, href: "/doctor/ai-tools", icon: Sparkles },
  ].filter((t) => t.value > 0);

  // Recent patient activity feed, newest first.
  const activityFeed = [
    ...recentLabResults.map((r) => ({
      key: `lab-${r.id}`,
      at: r.createdAt,
      patient: `${r.patient.firstName} ${r.patient.lastName}`,
      text: r.interpretation ? `Lab result uploaded — ${r.interpretation}` : `Lab result uploaded (${r.panelType})`,
      icon: FlaskConical,
      href: "/doctor/lab-requests",
    })),
    ...recentPrescriptions.map((p) => ({
      key: `rx-${p.id}`,
      at: p.issuedAt,
      patient: `${p.patient.firstName} ${p.patient.lastName}`,
      text: "Prescription issued",
      icon: FileText,
      href: "/doctor/prescriptions",
    })),
    ...recentConsultations.map((c) => ({
      key: `consult-${c.id}`,
      at: c.createdAt,
      patient: `${c.patient.firstName} ${c.patient.lastName}`,
      text: c.status === "DRAFT" ? "Consultation drafted" : "Consultation completed",
      icon: Stethoscope,
      href: "/doctor/consultations",
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 6);

  const openCalls = await findOpenCalls({ AND: [{ doctorId: doctor.id }, visibleToDoctor] });

  const modules = [
    { href: "/doctor/patients", label: "My patients", desc: "Search patient records and history", icon: Users },
    { href: "/doctor/consultations", label: "Write consultation", desc: "Create consultation reports", icon: ClipboardList },
    { href: "/doctor/schedule", label: "Schedule", desc: "Publish your availability", icon: Calendar },
    { href: "/doctor/ai-tools", label: "AI review", desc: "Approve or reject AI summaries", icon: Sparkles },
    { href: "/doctor/chat", label: "Patient chat", desc: "Message your patients", icon: MessageSquare },
    { href: "/doctor/admit", label: "Care roster", desc: "Discharge or re-admit patients", icon: Building2 },
  ];

  return (
    <div className="w-full space-y-5">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs text-muted-foreground">Doctor workspace <span aria-hidden="true">/</span> Overview</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight"><LocalGreeting name={user.name ?? "Doctor"} /></h1>
          <p className="mt-1 text-sm text-muted-foreground">Your day at a glance. Here is what needs your attention.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {doctorData.verificationStatus === "VERIFIED" && (
              <Badge className="rounded-md bg-emerald-50 text-emerald-800 hover:bg-emerald-50">
                <BadgeCheck className="mr-1 h-3 w-3" /> Verified
              </Badge>
            )}
            {doctorData.licenseVerification === "VERIFIED" && (
              <Badge className="rounded-md bg-sky-50 text-sky-800 hover:bg-sky-50">
                <Award className="mr-1 h-3 w-3" /> License verified
              </Badge>
            )}
            {isLicenseExpiringSOon && (
              <Badge variant="destructive" className="rounded-md">
                <AlertCircle className="mr-1 h-3 w-3" /> License expiring soon
              </Badge>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/doctor/schedule">
            <Button variant="outline" size="sm" className="rounded-lg">
              <Calendar className="mr-2 h-4 w-4" /> View schedule
            </Button>
          </Link>
          <Link href="/doctor/booking-requests">
            <Button size="sm" className="rounded-lg">Booking requests</Button>
          </Link>
        </div>
      </header>

      <OpenCallBanner isDoctor calls={openCalls.map((a) => ({ id: a.id, scheduledAt: a.scheduledAt, withName: `${a.patient.firstName} ${a.patient.lastName}` }))} />

      <section aria-label="Practice overview" className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href} className="min-w-0">
            <Card className="h-full rounded-xl shadow-none transition-colors hover:bg-muted/30">
              <CardContent className="flex min-h-28 items-start justify-between gap-3 p-4">
                <div>
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                  <p className="mt-3 text-2xl font-semibold tracking-tight">{stat.value}</p>
                </div>
                <stat.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.85fr)]">
      <section aria-label="Today and upcoming work" className="contents">
        <Card className="overflow-hidden rounded-xl shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-3 border-b px-4 py-3">
            <div>
              <CardTitle className="text-base">Today&apos;s appointments</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">{todaysAppointments.length} shown · {formatDate(dayStart)}</p>
            </div>
            <Link href="/doctor/booking-requests" className="text-xs font-medium text-foreground underline-offset-4 hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="p-0">
            {todaysAppointments.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/30 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">Time</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Patient</th>
                      <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">Visit</th>
                      <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">Status</th>
                      <th scope="col" className="px-4 py-2.5 font-medium"><span className="sr-only">Action</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {todaysAppointments.map((appointment) => (
                      <tr key={appointment.id}>
                        <td className="px-4 py-3 text-xs">{formatDoctorDateTime(appointment.scheduledAt, doctor.timeZone)}</td>
                        <td className="px-4 py-3 font-medium">{appointment.patient.firstName} {appointment.patient.lastName}</td>
                        <td className="hidden px-4 py-3 text-xs text-muted-foreground sm:table-cell">{APPOINTMENT_MODE_LABEL[appointment.mode] ?? "Consultation"}</td>
                        <td className="hidden px-4 py-3 sm:table-cell">
                          <Badge variant={appointment.status === "CONFIRMED" ? "secondary" : "outline"} className="rounded-md text-[11px]">
                            {appointment.status === "IN_PROGRESS" ? "In progress" : appointment.status === "CONFIRMED" ? "Confirmed" : "Awaiting reply"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {callBlockReason(appointment) === null ? (
                            <Link href={`/doctor/booking-requests/${appointment.id}/call`} className={buttonVariants({ size: "touch" })}>Start visit</Link>
                          ) : (
                            <Link href={buildClinicalWorkspaceHref(appointment.patient.id, appointment.id)} className="text-xs font-medium underline-offset-4 hover:underline">Open consultation</Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="p-4 text-sm text-muted-foreground">No appointments are scheduled for today.</p>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-xl shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
            <CardTitle className="text-base">Your schedule</CardTitle>
            <Link href="/doctor/schedule" className="text-xs font-medium text-foreground underline-offset-4 hover:underline">Manage</Link>
          </CardHeader>
          <CardContent className="space-y-2 px-4 pb-4 pt-0">
            {upcoming.length ? upcoming.slice(0, 4).map((appointment) => (
              <div key={appointment.id} className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{appointment.patient.firstName} {appointment.patient.lastName}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{formatClinicDateTime(appointment.scheduledAt)}</p>
                </div>
                <Badge variant={appointment.status === "CONFIRMED" ? "secondary" : "outline"} className="shrink-0 rounded-md text-[11px]">
                  {appointment.status === "CONFIRMED" ? "Confirmed" : "Pending"}
                </Badge>
              </div>
            )) : <p className="py-2 text-sm text-muted-foreground">No upcoming appointments.</p>}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Items needing attention" className="contents">
        <Card className="rounded-xl shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
            <CardTitle className="text-base">Clinical tasks</CardTitle>
            <span className="text-xs text-muted-foreground">{clinicalTasks.length} open</span>
          </CardHeader>
          <CardContent className="space-y-1 px-4 pb-4 pt-0">
            {clinicalTasks.length ? clinicalTasks.map((task) => (
              <Link key={task.label} href={task.href} className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-0">
                <span className="flex items-center gap-2 text-sm"><task.icon className="h-4 w-4 text-muted-foreground" />{task.label}</span>
                <Badge variant="secondary" className="rounded-md">{task.value}</Badge>
              </Link>
            )) : <p className="py-2 text-sm text-muted-foreground">You&apos;re all caught up.</p>}
          </CardContent>
        </Card>

        <Card className="rounded-xl shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
            <CardTitle className="text-base">Results to review</CardTitle>
            <Link href="/doctor/lab-requests" className="text-xs font-medium text-foreground underline-offset-4 hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="space-y-1 px-4 pb-4 pt-0">
            {pendingLabResults.length ? pendingLabResults.map((result) => (
              <Link key={result.id} href="/doctor/lab-requests" className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-0">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{result.patient.firstName} {result.patient.lastName}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{result.panelType}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatClinicDateTime(result.createdAt)}</span>
              </Link>
            )) : <p className="py-2 text-sm text-muted-foreground">No recent results need review.</p>}
          </CardContent>
        </Card>
      </section>

      </div>
      <details className="rounded-xl border border-border bg-card px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">More workspace details</summary>
        <div className="mt-5 space-y-6">

        <Card className="beeline-card overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-3 border-b bg-muted/20 px-5 py-4">
            <CardTitle className="text-lg">My Patients</CardTitle>
            <Link href="/doctor/patients" className="text-sm font-medium text-primary hover:underline">View all patients</Link>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {myPatients.length === 0 && <p className="text-sm text-muted-foreground">No active patients yet.</p>}
            {myPatients.map(({ patient }) => (
              <Link key={patient.id} href={`/patients/${patient.id}`} className="flex min-w-0 flex-col gap-1 rounded-xl border p-3 text-sm transition-colors hover:bg-muted/50">
                <span className="truncate font-medium">{patient.firstName} {patient.lastName}</span>
                <span className="truncate text-xs text-muted-foreground">Case: {patient.caseNumber}</span>
              </Link>
            ))}
          </CardContent>
        </Card>

        {/* Practice Statistics */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {/* Rating */}
          <Card className="beeline-card">
            <CardContent className="flex min-h-24 items-center justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Patient Rating</p>
                  <p className="text-2xl font-bold flex items-center gap-1">
                    {doctorData.ratingAvg.toFixed(1)}
                    <Star className="h-5 w-5 text-yellow-500" />
                  </p>
                  <p className="text-xs text-muted-foreground">{doctorData.ratingCount} reviews</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Active Patients */}
          <Card className="beeline-card">
            <CardContent className="flex min-h-24 items-center justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Active Patients</p>
                  <p className="text-2xl font-bold">{activePatients}</p>
                </div>
                <Users className="h-8 w-8 text-blue-500 opacity-50" />
              </div>
            </CardContent>
          </Card>

          {/* Total Consultations */}
          <Card className="beeline-card">
            <CardContent className="flex min-h-24 items-center justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Total Consultations</p>
                  <p className="text-2xl font-bold">{totalConsultations}</p>
                </div>
                <ClipboardList className="h-8 w-8 text-purple-500 opacity-50" />
              </div>
            </CardContent>
          </Card>

          {/* Services */}
          <Card className="beeline-card">
            <CardContent className="flex min-h-24 items-center justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Active Services</p>
                  <p className="text-2xl font-bold">{doctorServices.length}</p>
                </div>
                <Briefcase className="h-8 w-8 text-green-500 opacity-50" />
              </div>
            </CardContent>
          </Card>
        </div>

      <ProfileCompletenessCard completeness={completeness} title="Complete your public profile" />

      <NotificationsCard items={notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))} />

      {/* Account-specific suggestions */}
      <SuggestionsCard items={suggestionItems} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href}>
            <Card className="beeline-card h-full transition-colors hover:bg-muted/50">
              <CardContent className="p-4">
                <stat.icon className="h-5 w-5 text-muted-foreground" />
                <p className="mt-3 text-2xl font-bold">{stat.value}</p>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* Pending clinical tasks — the doctor's actionable queue */}
      {clinicalTasks.length > 0 && (
        <Card className="beeline-card border-orange-200 bg-orange-50">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-orange-600" />
              Pending Actions ({clinicalTasks.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {clinicalTasks.map((task) => (
              <Link key={task.label} href={task.href} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-white/50">
                <span className="flex items-center gap-3">
                  <task.icon className="h-4 w-4 text-muted-foreground" />
                  {task.label}
                </span>
                <Badge className="rounded-lg">{task.value}</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Practice Services */}
      {doctorServices.length > 0 && (
        <Card className="beeline-card">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-lg">My Services</CardTitle>
            <Link href="/doctor/services">
              <Button variant="ghost" size="sm">Manage</Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {doctorServices.map((service) => (
              <div key={service.id} className="flex items-center justify-between p-3 border border-gray-200 rounded-lg text-sm hover:bg-muted/50 transition-colors">
                <p className="font-medium">{service.name}</p>
                <Badge variant="outline">₦{service.price.toLocaleString()}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
      {/* Today's appointments */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="text-lg">Today&apos;s appointments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {todaysAppointments.length === 0 && <p className="text-sm text-muted-foreground">No appointments scheduled for today.</p>}
          {todaysAppointments.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-medium">
                  {a.patient.firstName} {a.patient.lastName}
                </p>
                <p className="text-xs text-muted-foreground">{formatClinicDateTime(a.scheduledAt)}</p>
              </div>
              <Badge variant={a.status === "CONFIRMED" ? "secondary" : "outline"} className="rounded-lg">
                {a.status === "CONFIRMED" ? "Confirmed" : "Awaiting your reply"}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Upcoming appointments */}
      <Card className="beeline-card">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-lg">Upcoming appointments</CardTitle>
          <Link href="/doctor/booking-requests">
            <Button variant="ghost" size="sm">View all</Button>
          </Link>
        </CardHeader>
        <CardContent className="space-y-3">
          {upcoming.length === 0 && <p className="text-sm text-muted-foreground">No upcoming appointments.</p>}
          {upcoming.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-medium">
                  {a.patient.firstName} {a.patient.lastName}
                </p>
                <p className="text-xs text-muted-foreground">{formatClinicDateTime(a.scheduledAt)}</p>
              </div>
              <Badge variant={a.status === "CONFIRMED" ? "secondary" : "outline"} className="rounded-lg">
                {a.status === "CONFIRMED" ? "Confirmed" : "Awaiting your reply"}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* Follow-up patients */}
        <Card className="beeline-card">
          <CardHeader>
            <CardTitle className="text-lg">Follow-up patients</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {followUps.length === 0 && <p className="text-sm text-muted-foreground">No follow-ups due.</p>}
            {followUps.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium">
                    {c.patient.firstName} {c.patient.lastName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Follow-up {c.followUpDate ? formatClinicDateTime(c.followUpDate) : ""}
                  </p>
                </div>
                <Badge variant="outline" className="rounded-lg">{c.status === "DRAFT" ? "Draft" : "Finalised"}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Recent consultations */}
        <Card className="beeline-card">
          <CardHeader>
            <CardTitle className="text-lg">Recent consultations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentConsultations.length === 0 && <p className="text-sm text-muted-foreground">No consultations yet.</p>}
            {recentConsultations.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium">
                    {c.patient.firstName} {c.patient.lastName}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatClinicDateTime(c.createdAt)}</p>
                </div>
                <Badge variant={c.status === "FINALIZED" ? "secondary" : "outline"} className="rounded-lg">
                  {c.status === "FINALIZED" ? "Finalised" : "Draft"}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Recent patient activity */}
      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="text-lg">Recent patient activity</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {activityFeed.length === 0 && <p className="text-sm text-muted-foreground">No recent activity for your patients.</p>}
          {activityFeed.map((item) => (
            <Link key={item.key} href={item.href} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-muted/50">
              <span className="flex min-w-0 items-center gap-3">
                <item.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="font-medium">{item.patient}</span>
                  <span className="text-muted-foreground"> — {item.text}</span>
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{formatClinicDateTime(item.at)}</span>
            </Link>
          ))}
        </CardContent>
      </Card>

      {/* Quick Access Modules */}
      <div>
        <h2 className="text-lg font-semibold mb-3">Quick Access</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((m) => (
            <Link key={m.href} href={m.href}>
              <Card className="beeline-card h-full transition-colors hover:bg-muted/50">
                <CardContent className="flex items-start gap-3 p-4">
                  <m.icon className="mt-0.5 h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-semibold">{m.label}</p>
                    <p className="text-xs text-muted-foreground">{m.desc}</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>
        </div>
      </details>
    </div>
  );
}