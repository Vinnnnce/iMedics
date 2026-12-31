import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId, parseQuery } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { clinicInstant, slotsOnClinicDate } from "@/lib/clinic-time";
import { expireStalePayments } from "@/lib/payments/service";
import { ACTIVE_APPOINTMENT_STATUSES, MAX_APPOINTMENT_MINUTES, addMinutes, overlaps } from "@/lib/appointments";

const querySchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD") });

// GET /api/doctors/[id]/availability?date=YYYY-MM-DD — future booking slots (with a taken flag) on a Nigeria (WAT) date.
export const GET = withAuth<{ id: string }>(null, async (req, { params }) => {
  const doctorId = parseId((await params).id);
  const { date } = parseQuery(req, querySchema);

  const doctor = await prisma.doctorProfile.findFirst({
    where: { id: doctorId, verificationStatus: "VERIFIED", acceptingPatients: true, user: { status: "ACTIVE", deletedAt: null } },
    select: { id: true, timeZone: true },
  });
  if (!doctor) throw notFound("Doctor not found");

  // Slots held by abandoned payments become free again.
  await expireStalePayments();

  const windows = await prisma.doctorSchedule.findMany({ where: { doctorId, isActive: true } });

  const dayStart = clinicInstant(date, 0);
  const dayEnd = clinicInstant(date, 24 * 60);
  const booked = await prisma.appointment.findMany({
    where: {
      doctorId,
      status: { in: ACTIVE_APPOINTMENT_STATUSES },
      scheduledAt: { gte: addMinutes(dayStart, -MAX_APPOINTMENT_MINUTES), lt: dayEnd },
    },
    select: { scheduledAt: true, durationMinutes: true, bufferMinutes: true },
  });

  const now = new Date();
  const slots = slotsOnClinicDate(windows, date, doctor.timeZone)
    .filter(({ startsAt }) => startsAt > now)
    // Booked times are returned as taken, not hidden, so patients can see why they cannot pick them.
    .map(({ startsAt, durationMinutes, bufferMinutes }) => ({
      startsAt: startsAt.toISOString(),
      durationMinutes,
      taken: booked.some((b) => overlaps(startsAt, durationMinutes + bufferMinutes, b.scheduledAt, b.durationMinutes + b.bufferMinutes)),
    }));

  return NextResponse.json({ date, slots });
});
