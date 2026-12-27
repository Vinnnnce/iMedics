import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { appUrl, sendEmail } from "@/lib/notifications/email";
import { canMoveConnection, INVITE_TTL_DAYS, newInviteToken, normaliseScopes, SHARING_SCOPES, webhookUrlProblem, type ConnectionStatus } from "@/lib/partners";
import { sealSecret } from "@/lib/secret-box";

const inviteSchema = z.object({ email: z.string().trim().toLowerCase().email().max(200), message: z.string().trim().max(500).optional() });
const patchSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED"]).optional(),
  reason: z.string().trim().min(3).max(300).optional(),
  scopes: z.record(z.enum(SHARING_SCOPES), z.boolean()).optional(),
  integrationMode: z.enum(["MANUAL", "API", "WEBHOOK"]).optional(),
  webhookUrl: z.string().trim().url().max(500).nullish(),
  rotateWebhookSecret: z.boolean().optional(),
  contract: z.record(z.string(), z.unknown()).optional(),
});

const load = async (hospitalId: string, id: string) => {
  const partner = await prisma.partnerOrganisation.findFirst({ where: { id, hospitalId, archivedAt: null }, include: { connections: true } });
  if (!partner) throw notFound("Partner not found");
  return partner;
};

// POST — invite the partner's authorised administrator. The one-time link is e-mailed; only its hash is stored.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  const partner = await load(access.facility.id, parseId((await params).id));
  const body = await parseBody(req, inviteSchema);
  const existing = partner.connections[0];
  if (existing && !["EXPIRED", "DECLINED"].includes(existing.status)) throw conflict(`A connection already exists (${existing.status.toLowerCase()})`);
  const { token, hash } = newInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000);
  const data = { status: "INVITED", inviteEmail: body.email, inviteTokenHash: hash, inviteExpiresAt: expiresAt, invitedById: user.id, scopes: {}, acceptedById: null, acceptedAt: null, statusReason: null, statusChangedAt: new Date(), statusChangedById: user.id };
  const connection = existing
    ? await prisma.providerConnection.update({ where: { id: existing.id }, data })
    : await prisma.providerConnection.create({ data: { ...data, hospitalId: access.facility.id, partnerId: partner.id } });
  const link = `${appUrl().replace(/\/+$/, "")}/invite/partner/${token}`;
  let emailed = true;
  try {
    await sendEmail({
      to: body.email, subject: `${access.facility.laboratoryName ?? "A hospital"} invites you to connect on Medic1905`,
      sender: "facilities",
      text: [`${access.facility.laboratoryName ?? "A hospital"} would like to connect with ${partner.name} on Medic1905.`, body.message ?? "", "Review the terms and accept here:", link, `This link expires on ${expiresAt.toISOString().slice(0, 10)} and works once. Sign in with this e-mail address.`].filter(Boolean).join("\n"),
      html: `<p>${access.facility.laboratoryName ?? "A hospital"} would like to connect with <b>${partner.name}</b> on Medic1905.</p><p><a href="${link}">Review the terms and accept</a></p><p>This link expires on ${expiresAt.toISOString().slice(0, 10)} and works once. Sign in with this e-mail address.</p>`,
      idempotencyKey: `partner-invite-${connection.id}-${hash.slice(0, 12)}`,
    });
  } catch { emailed = false; }
  await auditHis(access, "PARTNER_INVITED", "ProviderConnection", connection.id, req, { details: { partnerId: partner.id } });
  // The link is returned once so an administrator can share it manually if e-mail delivery is not configured.
  return NextResponse.json({ connection: { id: connection.id, status: connection.status, inviteExpiresAt: expiresAt }, emailed, ...(emailed ? {} : { inviteUrl: link }) }, { status: 201 });
});

// PATCH — configure scopes/integration, activate, suspend or revoke. Revoke/suspend take effect immediately (queued data is held).
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  const partner = await load(access.facility.id, parseId((await params).id));
  const connection = partner.connections[0];
  if (!connection) throw notFound("No connection to update");
  const body = await parseBody(req, patchSchema);
  const status = connection.status as ConnectionStatus;
  if (body.status) {
    if (!canMoveConnection(status, body.status)) throw conflict(`A ${status.toLowerCase()} connection cannot become ${body.status.toLowerCase()}`);
    if (body.status !== "ACTIVE" && !body.reason) throw badRequest("A reason is required to suspend or revoke a connection");
  }
  if (["REVOKED", "DECLINED", "EXPIRED"].includes(status)) throw conflict("This connection is closed; send a new invitation");
  const mode = body.integrationMode ?? connection.integrationMode;
  if (mode === "WEBHOOK") {
    const url = body.webhookUrl ?? connection.webhookUrl;
    if (!url) throw badRequest("A webhook URL is required for webhook integration");
    const problem = webhookUrlProblem(url);
    if (problem) throw badRequest(problem);
  }
  let newSecret: string | undefined;
  const needsSecret = mode === "WEBHOOK" && (body.rotateWebhookSecret || !connection.webhookSecretEnc);
  if (needsSecret) newSecret = `whsec_${randomBytes(24).toString("base64url")}`;
  const scopes = body.scopes ? normaliseScopes(body.scopes) : undefined;
  const activating = body.status === "ACTIVE";
  if (activating && !Object.keys(scopes ?? normaliseScopes(connection.scopes)).length) throw badRequest("Grant at least one sharing scope before activating");
  const updated = await prisma.providerConnection.update({
    where: { id: connection.id },
    data: {
      ...(body.status ? { status: body.status, statusReason: body.reason ?? null, statusChangedAt: new Date(), statusChangedById: user.id } : {}),
      ...(scopes ? { scopes } : {}), ...(body.integrationMode ? { integrationMode: body.integrationMode } : {}),
      ...(body.webhookUrl !== undefined ? { webhookUrl: body.webhookUrl } : {}), ...(newSecret ? { webhookSecretEnc: sealSecret(newSecret) } : {}),
      ...(body.contract ? { contract: body.contract as never } : {}),
    },
  });
  await auditHis(access, "PARTNER_CONNECTION_UPDATED", "ProviderConnection", connection.id, req, { details: { from: status, to: body.status ?? null, scopes: scopes ? Object.keys(scopes) : undefined, reason: body.reason ?? null } });
  return NextResponse.json({ connection: { ...updated, webhookSecretEnc: undefined, inviteTokenHash: undefined }, ...(newSecret ? { webhookSecret: newSecret, webhookSecretNote: "Shown once. Store it securely; it signs every delivery." } : {}) });
});
