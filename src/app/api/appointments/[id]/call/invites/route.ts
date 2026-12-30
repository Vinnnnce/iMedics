import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { conflict } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { assertPlatformPolicy } from "@/lib/platform/access";
import { phoneSchema } from "@/lib/messaging/phone";
import { requireCallAppointment } from "@/lib/calls/access";
import { callBlockReason } from "@/lib/calls/rules";
import { assertGuestInvitesConfigured, inviteSelect } from "@/lib/calls/guests";

export const GET = withAuth<{ id: string }>(["PATIENT", "DOCTOR"], async (_req, { user, params }) => {
  const appointment = await requireCallAppointment(user, parseId((await params).id));
  const invites = appointment.callSession
    ? await prisma.callInvite.findMany({ where: { sessionId: appointment.callSession.id, status: { in: ["PENDING", "APPROVED"] } }, select: inviteSelect })
    : [];
  return NextResponse.json({ invites });
});

const bodySchema = z.object({ name: z.string().trim().min(2).max(80), phone: phoneSchema, role: z.enum(["CAREGIVER", "INTERPRETER"]) });

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const data = await parseBody(req, bodySchema);
  await assertPlatformPolicy(user, "FEATURE", "TELEMEDICINE", "EDIT");
  assertGuestInvitesConfigured();
  const appointment = await requireCallAppointment(user, id);
  const blocked = callBlockReason(appointment);
  if (blocked) throw conflict(blocked);
  if (appointment.callSession?.endedAt) throw conflict("The doctor has ended this call");

  const session = await prisma.callSession.upsert({ where: { appointmentId: id }, create: { appointmentId: id, roomName: `appt-${id}` }, update: {} });
  const open = await prisma.callInvite.count({ where: { sessionId: session.id, status: { in: ["PENDING", "APPROVED"] } } });
  if (open > 0) throw conflict("Remove the current guest before inviting another");

  const invite = await prisma.callInvite.create({ data: { sessionId: session.id, ...data }, select: inviteSelect });
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: "CALL_GUEST_REQUESTED", resourceType: "call_invites", resourceId: invite.id, req });
  return NextResponse.json({ invite }, { status: 201 });
}, { rateLimit: { scope: "call-invite", limit: 10, windowSeconds: 60 * 60 } });
