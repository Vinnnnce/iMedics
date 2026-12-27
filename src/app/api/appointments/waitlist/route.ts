import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

const createSchema = z.object({
  doctorId: z.string().uuid(),
  earliestAt: z.coerce.date(),
  latestAt: z.coerce.date(),
  mode: z.enum(["VIDEO", "CHAT", "IN_PERSON"]).default("VIDEO"),
  reason: z.string().trim().max(1000).optional(),
});

export const POST = withAuth(["PATIENT"], async (req, { user }) => {
  const input = await parseBody(req, createSchema);
  if (input.latestAt <= input.earliestAt) throw badRequest("The latest date must be after the earliest date");
  if (input.earliestAt <= new Date()) throw badRequest("Waitlist availability must start in the future");

  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw badRequest("Complete patient registration before joining a waitlist");

  const doctor = await prisma.doctorProfile.findFirst({
    where: { id: input.doctorId, verificationStatus: "VERIFIED", acceptingPatients: true, user: { status: "ACTIVE", deletedAt: null } },
    select: { id: true, userId: true },
  });
  if (!doctor) throw notFound("Doctor not found");

  const existing = await prisma.appointmentWaitlist.findFirst({
    where: { patientId: patient.id, doctorId: doctor.id, status: { in: ["WAITING", "OFFERED"] } },
  });
  if (existing) throw conflict("You already have an active waitlist request with this doctor");

  const entry = await prisma.appointmentWaitlist.create({
    data: {
      patientId: patient.id,
      doctorId: doctor.id,
      earliestAt: input.earliestAt,
      latestAt: input.latestAt,
      mode: input.mode,
      reason: input.reason ?? null,
    },
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "APPOINTMENT_WAITLIST_JOINED",
    resourceType: "AppointmentWaitlist",
    resourceId: entry.id,
    details: { doctorId: doctor.id, earliestAt: input.earliestAt, latestAt: input.latestAt },
    req,
  });

  return NextResponse.json({ entry }, { status: 201 });
});

export const GET = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  let where: Prisma.AppointmentWaitlistWhereInput;
  if (user.role === "PATIENT") {
    const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
    if (!patient) return NextResponse.json({ entries: [] });
    where = { patientId: patient.id };
  } else {
    const doctor = await prisma.doctorProfile.findFirst({ where: { userId: user.id }, select: { id: true } });
    if (!doctor) return NextResponse.json({ entries: [] });
    where = { doctorId: doctor.id };
  }

  const entries = await prisma.appointmentWaitlist.findMany({
    where,
    orderBy: [{ status: "asc" }, { earliestAt: "asc" }],
    take: 100,
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true } },
      doctor: { select: { id: true, user: { select: { name: true } } } },
    },
  });
  return NextResponse.json({ entries });
});
