import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { conflict } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireCallAppointment } from "@/lib/calls/access";
import { getCallProvider } from "@/lib/calls/twilio";

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const appointment = await requireCallAppointment(user, parseId((await params).id));
  const session = appointment.callSession;
  if (!session) throw conflict("This call has not started");

  await getCallProvider().endRoom(session.roomName);
  await prisma.callSession.update({ where: { id: session.id }, data: { endedAt: session.endedAt ?? new Date() } });
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: "CALL_ENDED", resourceType: "call_sessions", resourceId: session.id, req });
  return NextResponse.json({ ended: true });
});
