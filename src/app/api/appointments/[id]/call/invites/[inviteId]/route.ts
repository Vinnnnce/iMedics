import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { forbidden, notFound } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireCallAppointment } from "@/lib/calls/access";
import { approveInvite } from "@/lib/calls/guests";
import { guestIdentity } from "@/lib/calls/provider";
import { getCallProvider } from "@/lib/calls/twilio";

const bodySchema = z.object({ action: z.enum(["approve", "decline", "remove"]) });

export const PATCH = withAuth<{ id: string; inviteId: string }>(["PATIENT", "DOCTOR"], async (req, { user, params }) => {
  const { id, inviteId } = await params;
  const { action } = await parseBody(req, bodySchema);
  // Consent belongs to the patient; either side may remove the guest.
  if (action !== "remove" && user.role !== "PATIENT") throw forbidden("Only the patient can answer this invitation");

  const appointment = await requireCallAppointment(user, parseId(id));
  const session = appointment.callSession;
  const invite = session && (await prisma.callInvite.findFirst({ where: { id: parseId(inviteId), sessionId: session.id } }));
  if (!session || !invite) throw notFound("Invitation not found");

  if (action === "approve") await approveInvite(invite.id);
  else if (action === "decline") await prisma.callInvite.updateMany({ where: { id: invite.id, status: "PENDING" }, data: { status: "DECLINED" } });
  else {
    await prisma.callInvite.update({ where: { id: invite.id }, data: { status: "REMOVED", tokenHash: null } });
    if (invite.usedAt) await getCallProvider().removeParticipant(session.roomName, guestIdentity(invite.id));
  }

  const audit = { approve: "CALL_GUEST_APPROVED", decline: "CALL_GUEST_DECLINED", remove: "CALL_GUEST_REMOVED" }[action];
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: appointment.patientId, action: audit, resourceType: "call_invites", resourceId: invite.id, req });
  return NextResponse.json({ ok: true });
});
