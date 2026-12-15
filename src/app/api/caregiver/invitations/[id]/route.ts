import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { answerInvitation } from "@/lib/caregiver/service";

const bodySchema = z.object({ decision: z.enum(["ACCEPT", "DECLINE"]) });

// POST /api/caregiver/invitations/[id] — accept or decline. Only the account holding the invited email can answer.
export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const { decision } = await parseBody(req, bodySchema);
  const grant = await answerInvitation(user, id, decision);
  await writeAudit({
    userId: user.id, actorRole: user.role, patientId: grant.patientId, action: decision === "ACCEPT" ? "CAREGIVER_ACCEPTED" : "CAREGIVER_DECLINED",
    resourceType: "CaregiverGrant", resourceId: id, req,
  });
  return NextResponse.json({ grant: { id: grant.id, status: grant.status, scopes: grant.scopes, expiresAt: grant.expiresAt } });
});
