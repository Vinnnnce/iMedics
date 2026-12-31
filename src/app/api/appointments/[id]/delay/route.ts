import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, parseId, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { canReportDelay, DELAY_OPTIONS } from "@/lib/appointment-delay";
import { requireCallAppointment } from "@/lib/calls/access";
import { conflict } from "@/lib/errors";
import { queueNotification } from "@/lib/notifications/service";

const schema = z.object({ minutes: z.literal([...DELAY_OPTIONS]) });

// POST /api/appointments/[id]/delay — the doctor tells the patient they are running late.
export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const { minutes } = await parseBody(req, schema);
  const appointment = await requireCallAppointment(user, id);

  if (appointment.status !== "CONFIRMED" && appointment.status !== "IN_PROGRESS") throw conflict("This appointment is not confirmed");
  if (!canReportDelay(appointment.scheduledAt)) throw conflict("You can report a delay from 3 hours before until 1 hour after the start time");

  await queueNotification(appointment.patient.userId, { kind: "APPOINTMENT_DELAYED", appointmentId: id, minutes });
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: "APPOINTMENT_DELAY_REPORTED", resourceType: "Appointment", resourceId: id, req });
  return NextResponse.json({ sent: true });
}, { rateLimit: { scope: "appointment-delay", limit: 6, windowSeconds: 10 * 60 } });
