import { notFound } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { ScheduleEditor } from "@/components/doctor/schedule-editor";
import { prisma } from "@/lib/prisma";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";

export default async function DoctorSchedulePage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();

  const windows = await prisma.doctorSchedule.findMany({
    where: { doctorId: doctor.id },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    select: { dayOfWeek: true, startTime: true, endTime: true, slotMinutes: true, bufferMinutes: true },
  });

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">Schedule Management</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Set weekly availability windows so patients know when they can book you.
          </p>
        </div>
      </div>
      <ScheduleEditor initial={windows} initialTimeZone={doctor.timeZone} />
    </div>
  );
}
