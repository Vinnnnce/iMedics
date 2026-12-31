import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { conflict } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { assertPlatformPolicy } from "@/lib/platform/access";
import { requireCallAppointment } from "@/lib/calls/access";
import { callBlockReason, callWindow } from "@/lib/calls/rules";
import { callIdentity } from "@/lib/calls/provider";
import { getCallProvider } from "@/lib/calls/twilio";
import { announceArrival } from "@/lib/calls/arrival";

export const POST = withAuth<{ id: string }>(["PATIENT", "DOCTOR"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  await assertPlatformPolicy(user, "FEATURE", "TELEMEDICINE", "EDIT");
  const appointment = await requireCallAppointment(user, id);

  const blocked = callBlockReason(appointment);
  if (blocked) throw conflict(blocked);
  if (appointment.callSession?.endedAt) throw conflict("The doctor has ended this call");

  const provider = getCallProvider();
  const session = await prisma.callSession.upsert({
    where: { appointmentId: id },
    create: { appointmentId: id, roomName: `appt-${id}` },
    update: {},
  });
  const roomSid = await provider.ensureRoom(session.roomName);
  if (!session.roomSids.includes(roomSid)) {
    await prisma.callSession.update({ where: { id: session.id }, data: { roomSids: { push: roomSid } } });
  }
  const ttlSeconds = Math.max(60, Math.floor((callWindow(appointment).closesAt.getTime() - Date.now()) / 1000));
  const token = provider.issueToken({
    roomName: session.roomName,
    identity: callIdentity(user.role === "DOCTOR" ? "DOCTOR" : "PATIENT", session.id),
    ttlSeconds,
  });
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: "CALL_TOKEN_ISSUED", resourceType: "call_sessions", resourceId: session.id, req });
  await announceArrival(user.role === "DOCTOR" ? appointment.patient.userId : appointment.doctor.userId, id);
  return NextResponse.json({ token, roomName: session.roomName });
}, { rateLimit: { scope: "call-token", limit: 30, windowSeconds: 10 * 60 } });
