import type { Prisma, User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { APPOINTMENT_MODE_LABEL } from "@/lib/appointment-labels";
import { visibleToDoctor } from "@/lib/booking";
import { listDoctors } from "@/lib/data/doctors";
import { formatClinicDateTime } from "@/lib/format";
import type { SearchHit } from "./types";

const LIMIT = 5;

/** Match every word against either name, so "ada obi" finds Ada Obi. */
function patientNameFilter(query: string): Prisma.PatientWhereInput {
  return {
    AND: query.split(/\s+/).map((word) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" } },
        { lastName: { contains: word, mode: "insensitive" } },
        { caseNumber: { contains: word, mode: "insensitive" } },
      ],
    })),
  };
}

async function searchAsPatient(user: User, query: string): Promise<SearchHit[]> {
  const [{ doctors }, appointments] = await Promise.all([
    listDoctors({ search: query, limit: LIMIT }),
    prisma.appointment.findMany({
      where: { patient: { userId: user.id, deletedAt: null }, doctor: { user: { name: { contains: query, mode: "insensitive" } } } },
      orderBy: { scheduledAt: "desc" },
      take: LIMIT,
      select: { id: true, scheduledAt: true, mode: true, doctor: { select: { user: { select: { name: true } } } } },
    }),
  ]);
  return [
    ...doctors.map((d): SearchHit => ({ kind: "doctor", id: d.id, title: d.name ?? "Doctor", subtitle: [d.specialty, d.location].filter(Boolean).join(" · "), href: `/doctors/${d.id}` })),
    ...appointments.map((a): SearchHit => ({ kind: "appointment", id: a.id, title: a.doctor.user.name ?? "Doctor", subtitle: `${APPOINTMENT_MODE_LABEL[a.mode]} · ${formatClinicDateTime(a.scheduledAt)}`, href: "/patient/appointments" })),
  ];
}

/** A doctor only ever finds patients already in their care. */
async function searchAsDoctor(user: User, query: string): Promise<SearchHit[]> {
  const doctor = await getVerifiedDoctorProfile(user);
  const patient: Prisma.PatientWhereInput = { AND: [{ deletedAt: null }, patientNameFilter(query)] };
  const [assignments, appointments] = await Promise.all([
    prisma.patientAssignment.findMany({
      where: { doctorId: doctor.id, patient },
      orderBy: [{ status: "asc" }, { admittedAt: "desc" }],
      take: LIMIT,
      select: { patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true } } },
    }),
    prisma.appointment.findMany({
      where: { AND: [{ doctorId: doctor.id, patient }, visibleToDoctor] },
      orderBy: { scheduledAt: "desc" },
      take: LIMIT,
      select: { id: true, scheduledAt: true, mode: true, patient: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  return [
    ...assignments.map(({ patient: p }): SearchHit => ({ kind: "patient", id: p.id, title: `${p.firstName} ${p.lastName}`, subtitle: p.caseNumber, href: `/patients/${p.id}` })),
    ...appointments.map((a): SearchHit => ({ kind: "appointment", id: a.id, title: `${a.patient.firstName} ${a.patient.lastName}`, subtitle: `${APPOINTMENT_MODE_LABEL[a.mode]} · ${formatClinicDateTime(a.scheduledAt)}`, href: "/doctor/booking-requests" })),
  ];
}

export function searchFor(user: User, query: string): Promise<SearchHit[]> {
  return user.role === "DOCTOR" ? searchAsDoctor(user, query) : searchAsPatient(user, query);
}
