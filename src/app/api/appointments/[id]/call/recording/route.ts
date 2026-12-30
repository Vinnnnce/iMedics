import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { conflict } from "@/lib/errors";
import { requireCallAppointment } from "@/lib/calls/access";
import { startRecording, stopRecording } from "@/lib/calls/recording";

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const { recording } = await parseBody(req, z.object({ recording: z.boolean() }));
  const appointment = await requireCallAppointment(user, parseId((await params).id));
  const session = appointment.callSession;
  if (!session || session.endedAt) throw conflict("There is no open call to record");

  if (recording) await startRecording(session);
  else await stopRecording(session);
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: recording ? "CALL_RECORDING_STARTED" : "CALL_RECORDING_STOPPED", resourceType: "call_sessions", resourceId: session.id, req });
  return NextResponse.json({ recording });
});
