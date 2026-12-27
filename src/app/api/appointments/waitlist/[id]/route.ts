import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

const patchSchema = z.object({
  action: z.enum(["CANCEL", "OFFER"]),
  offeredSlotAt: z.coerce.date().optional(),
});

export const PATCH = withAuth<{ id: string }>(["PATIENT", "DOCTOR"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const input = await parseBody(req, patchSchema);

  let access: Prisma.AppointmentWaitlistWhereInput;
  if (user.role === "PATIENT") {
    const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
    if (!patient) throw notFound("Waitlist request not found");
    access = { patientId: patient.id };
  } else {
    const doctor = await prisma.doctorProfile.findFirst({ where: { userId: user.id }, select: { id: true } });
    if (!doctor) throw notFound("Waitlist request not found");
    access = { doctorId: doctor.id };
  }

  const entry = await prisma.appointmentWaitlist.findFirst({ where: { AND: [{ id }, access] } });
  if (!entry) throw notFound("Waitlist request not found");
  if (input.action === "CANCEL") {
    if (entry.status === "CANCELLED" || entry.status === "BOOKED" || entry.status === "EXPIRED") {
      throw conflict("This waitlist request is already closed");
    }
  } else {
    if (user.role !== "DOCTOR") throw conflict("Only the doctor can offer a waitlist slot");
    if (entry.status !== "WAITING") throw conflict("Only a waiting request can receive an offer");
    if (!input.offeredSlotAt || input.offeredSlotAt < entry.earliestAt || input.offeredSlotAt > entry.latestAt) {
      throw conflict("The offered slot is outside the patient's availability");
    }
  }

  const expiresAt = input.action === "OFFER" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null;
  const updated = await prisma.appointmentWaitlist.update({
    where: { id },
    data: input.action === "CANCEL"
      ? { status: "CANCELLED" }
      : { status: "OFFERED", offeredAt: new Date(), offeredSlotAt: input.offeredSlotAt!, expiresAt },
  });


  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: entry.patientId,
    action: input.action === "CANCEL" ? "APPOINTMENT_WAITLIST_CANCELLED" : "APPOINTMENT_WAITLIST_OFFERED",
    resourceType: "AppointmentWaitlist",
    resourceId: id,
    req,
  });
  return NextResponse.json({ entry: updated });
});
