import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { visibleToDoctor } from "@/lib/booking";
import { notFound } from "@/lib/errors";

/** The appointment, only if this user is its patient or its doctor. */
export async function requireCallAppointment(user: User, id: string) {
  const access =
    user.role === "DOCTOR"
      ? { AND: [{ doctorId: (await getVerifiedDoctorProfile(user)).id }, visibleToDoctor] }
      : { patient: { userId: user.id, deletedAt: null } };
  const appointment = await prisma.appointment.findFirst({
    where: { AND: [{ id }, access] },
    include: { payment: { select: { status: true } }, patient: { select: { userId: true } }, doctor: { select: { userId: true } }, callSession: true },
  });
  if (!appointment) throw notFound("Appointment not found");
  return appointment;
}
