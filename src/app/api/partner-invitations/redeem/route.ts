import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { conflict, forbidden, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { hashToken, inviteUsable } from "@/lib/partners";

const schema = z.object({ token: z.string().min(20).max(200), decision: z.enum(["ACCEPT", "DECLINE"]), termsVersion: z.string().trim().max(40).optional() });

// POST /api/partner-invitations/redeem — the invited administrator accepts or declines. Requires a signed-in account whose
// e-mail matches the invitation; when the partner has its own facility account the user must be its active owner/manager.
export const POST = withAuth(null, async (req, { user }) => {
  const { token, decision, termsVersion } = await parseBody(req, schema);
  const connection = await prisma.providerConnection.findUnique({ where: { inviteTokenHash: hashToken(token) }, include: { partner: true } });
  if (!connection) throw notFound("Invitation not found");
  const usable = inviteUsable(connection, new Date());
  if (usable === "EXPIRED") {
    await prisma.providerConnection.update({ where: { id: connection.id }, data: { status: "EXPIRED", statusChangedAt: new Date(), inviteTokenHash: null } });
    throw conflict("This invitation has expired. Ask the hospital to send a new one.");
  }
  if (usable === "USED") throw conflict("This invitation has already been used");
  if (user.email.trim().toLowerCase() !== connection.inviteEmail) throw forbidden("Sign in with the e-mail address that was invited");
  if (decision === "ACCEPT") {
    if (!termsVersion) throw conflict("Accept the current terms to continue");
    const linkedId = connection.partner.linkedFacilityId;
    if (linkedId) {
      const member = await prisma.facilityStaff.findFirst({ where: { facilityId: linkedId, userId: user.id, status: "ACTIVE", facilityRole: { in: ["OWNER", "FACILITY_MANAGER"] } }, select: { id: true } });
      if (!member) throw forbidden("Only an owner or manager of the partner organisation can accept");
    }
  }
  const accepted = decision === "ACCEPT";
  await prisma.providerConnection.update({
    where: { id: connection.id },
    data: { status: accepted ? "ACCEPTED" : "DECLINED", inviteTokenHash: null, acceptedById: accepted ? user.id : null, acceptedAt: accepted ? new Date() : null, termsVersion: accepted ? termsVersion : null, statusChangedAt: new Date(), statusChangedById: user.id },
  });
  await writeAudit({ userId: user.id, actorRole: user.role, action: accepted ? "PARTNER_INVITATION_ACCEPTED" : "PARTNER_INVITATION_DECLINED", resourceType: "ProviderConnection", resourceId: connection.id, facilityId: connection.hospitalId, details: { termsVersion: termsVersion ?? null }, req });
  return NextResponse.json({ ok: true, status: accepted ? "ACCEPTED" : "DECLINED" });
});
