import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import type { FacilityKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { requireSuperAdmin, confirmSensitive } from "@/lib/platform/access";
import { GLOBAL_SWITCH_PREFIX, globalSwitchKey, MODULES, PLATFORM_STATES, SERVICE_TYPES, policyRulesSchema } from "@/lib/platform/policy";
import { platformPolicyNotificationBody, platformPolicyUserWhere } from "@/lib/platform/targeting";
import { controlAudit } from "@/lib/organization/security";
import { conflict, notFound, forbidden } from "@/lib/errors";

export const GET = withAuth(["ADMIN"], async (_req, { user }) => {
  await requireSuperAdmin(user);
  const now = new Date();
  const [policies, audit, facilityTypes, staff, departments, pendingCredentials, activeSubscriptions, expiredSubscriptions, ai, activeUsers, pendingUsers, grants] = await Promise.all([
    prisma.platformPolicy.findMany({ orderBy: { revision: "desc" }, distinct: ["key"] }),
    prisma.controlAuditEvent.findMany({ orderBy: { sequence: "desc" }, take: 100 }),
    prisma.labStaffProfile.groupBy({ by: ["kind"], _count: { _all: true } }),
    prisma.facilityStaff.count({ where: { status: "ACTIVE" } }),
    prisma.facilityDepartment.count({ where: { active: true } }),
    prisma.staffCredential.count({ where: { verificationStatus: { in: ["UNVERIFIED", "PENDING_VERIFICATION"] } } }),
    prisma.doctorSubscription.count({ where: { status: "ACTIVE", currentPeriodEnd: { gt: now } } }),
    prisma.doctorSubscription.count({ where: { currentPeriodEnd: { lte: now } } }),
    prisma.aiUsageLog.count({ where: { createdAt: { gte: new Date(now.getTime() - 30 * 86400000) } } }),
    prisma.user.count({ where: { deletedAt: null, status: "ACTIVE", lastActiveAt: { gte: new Date(now.getTime() - 30 * 86400000) } } }),
    prisma.user.count({ where: { deletedAt: null, status: "PENDING" } }),
    prisma.superAdminGrant.findMany({ select: { userId: true, grantedBy: true, createdAt: true, expiresAt: true, revokedAt: true, user: { select: { name: true, email: true } } } }),
  ]);
  const credentials = await prisma.staffCredential.findMany({
    where: { verificationStatus: { in: ["UNVERIFIED", "PENDING_VERIFICATION"] } }, take: 50, orderBy: { createdAt: "asc" },
    select: { id: true, type: true, number: true, authority: true, expiryDate: true, verificationStatus: true,
      staff: { select: { fullName: true, facility: { select: { laboratoryName: true } } } } },
  });
  return NextResponse.json({ policies, credentials, modules: MODULES, audit: audit.map((e) => ({ ...e, sequence: String(e.sequence) })),
    metrics: { facilityTypes, staff, departments, pendingCredentials, activeSubscriptions, expiredSubscriptions, aiRequests30d: ai, activeUsers30d: activeUsers, pendingUsers },
    security: { mfa: "verified", database: "connected", storage: "External storage telemetry not configured", clinicalAccess: "Not granted by platform administration" }, grants });
});

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("POLICY"), key: z.string().trim().regex(/^[a-zA-Z0-9_.:-]{2,100}$/),
    expectedRevision: z.number().int().min(0), kind: z.enum(["FEATURE", "DOCUMENT"]),
    resource: z.string().trim().min(1).max(120), mode: z.enum(PLATFORM_STATES),
    rules: policyRulesSchema, confirmation: z.string(), reason: z.string().trim().min(15).max(2000),
  }),
  z.object({ action: z.literal("VERIFY_CREDENTIAL"), id: z.string().uuid(), decision: z.enum(["VERIFIED", "REJECTED"]), reason: z.string().trim().min(15).max(2000), confirmation: z.string() }),
  z.object({
    action: z.literal("IMPACT_PREVIEW"),
    resource: z.string().trim().min(1).max(120),
    mode: z.enum(PLATFORM_STATES),
    rules: policyRulesSchema,
  }),
]);
export const POST = withAuth(["ADMIN"], async (req, { user }) => {
  await requireSuperAdmin(user);
  const body = await parseBody(req, schema);
  if (body.action === "IMPACT_PREVIEW") {
    const userWhere = platformPolicyUserWhere(body.rules);
    const facilityScope = {
      ...(body.rules.facilityIds.length ? { id: { in: body.rules.facilityIds } } : {}),
      ...(body.rules.facilityTypes.length ? { kind: { in: body.rules.facilityTypes as FacilityKind[] } } : {}),
    };
    const [users, facilities, pacsEndpoints] = await Promise.all([
      userWhere ? prisma.user.count({ where: userWhere }) : Promise.resolve(0),
      prisma.labStaffProfile.count({ where: facilityScope }),
      prisma.pacsEndpoint.count({
        where: {
          active: true,
          ...(body.rules.facilityIds.length || body.rules.facilityTypes.length ? { facility: facilityScope } : {}),
        },
      }),
    ]);
    return NextResponse.json({
      preview: {
        affectedUsers: users,
        affectedFacilities: facilities,
        activePacsEndpoints: pacsEndpoints,
        mode: body.mode,
        resource: body.resource,
        scheduledFrom: body.rules.startsAt,
        scheduledUntil: body.rules.endsAt,
        timezone: body.rules.timezone,
        destructive: body.mode === "DISABLED",
      },
    });
  }
  confirmSensitive(body, body.action === "POLICY" ? "APPLY POLICY" : "REVIEW CREDENTIAL");
  if (body.action === "POLICY" && body.rules.approvalRequired) {
    const approvalUserId = body.rules.approvalUserId;
    if (!approvalUserId || approvalUserId === user.id) throw forbidden("A different Super Administrator is required to approve this policy");
    const approver = await prisma.user.findUnique({ where: { id: approvalUserId }, select: { id: true, role: true, status: true, deletedAt: true } });
    if (!approver || approver.role !== "ADMIN" || approver.status !== "ACTIVE" || approver.deletedAt) throw forbidden("The designated approver is not an active administrator");
    const grant = await prisma.superAdminGrant.findUnique({ where: { userId: approvalUserId } });
    if (!grant || grant.revokedAt || (grant.expiresAt && grant.expiresAt <= new Date())) throw forbidden("The designated approver lacks an active Super Administrator grant");
  }
  if (body.action === "POLICY" && body.rules.emergencyOverride) {
    if (body.mode !== "DISABLED" && body.mode !== "MAINTENANCE") throw forbidden("Emergency override is limited to disabling or maintenance states");
    if (!body.rules.endsAt) throw forbidden("Emergency override must have an expiry time");
    const expires = new Date(body.rules.endsAt);
    if (expires.getTime() <= Date.now() || expires.getTime() - Date.now() > 60 * 60 * 1000) throw forbidden("Emergency override must expire within one hour");
  }
  if (body.action === "POLICY" && body.kind === "FEATURE") {
    const knownResources: readonly string[] = [...MODULES, ...SERVICE_TYPES, "*"];
    if (!knownResources.includes(body.resource)) throw forbidden("Unknown module or service");
  }
  if (body.action === "POLICY" && body.key.startsWith(GLOBAL_SWITCH_PREFIX)) {
    if (body.kind !== "FEATURE" || body.resource === "*" || body.key !== globalSwitchKey(body.resource)
      || !["ENABLED", "DISABLED"].includes(body.mode)
      || JSON.stringify(body.rules) !== JSON.stringify(policyRulesSchema.parse({}))) {
      throw forbidden("Global switches must use an unscoped enabled or disabled policy");
    }
  }
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('medic1905-platform-control'))::text`;
    if (body.action === "VERIFY_CREDENTIAL") {
      const credential = await tx.staffCredential.findUnique({ where: { id: body.id }, include: { staff: true } });
      if (!credential) throw notFound("Credential not found");
      if (credential.staff.userId === user.id) throw forbidden("Self-verification is not allowed");
      // A global reviewer is not a facility staff member: retain legacy staff verifier field, record global reviewer in audit.
      await tx.staffCredential.update({ where: { id: body.id }, data: { verificationStatus: body.decision, verifiedAt: new Date(), verifiedById: null } });
      await controlAudit(tx, user.id, credential.staff.facilityId, "ADMIN_CREDENTIAL_REVIEWED", body.id, { decision: body.decision, reason: body.reason });
      return { id: body.id };
    }
    const current = await tx.platformPolicy.findFirst({ where: { key: body.key }, orderBy: { revision: "desc" } });
    if ((current?.revision ?? 0) !== body.expectedRevision) throw conflict("Policy changed. Refresh and review the latest revision.");
    if (current && (current.resource !== body.resource || current.kind !== body.kind)) throw conflict("A policy key cannot be reused for a different resource");
    if (body.rules.approvalRequired) {
      const workflow = await tx.approvalWorkflow.upsert({
        where: { actionKey: "CHANGE_PLATFORM_POLICY" },
        create: {
          actionKey: "CHANGE_PLATFORM_POLICY",
          name: "Change platform service policy",
          description: "A designated, independent Super Administrator must approve this policy before it takes effect.",
          approverRoleKey: "SUPER_ADMIN",
          requiresReauth: true,
        },
        update: {
          name: "Change platform service policy",
          description: "A designated, independent Super Administrator must approve this policy before it takes effect.",
          approverRoleKey: "SUPER_ADMIN",
          secondApproverRoleKey: null,
          requiresReauth: true,
          active: true,
        },
      });
      const duplicate = await tx.approvalRequest.findFirst({
        where: { actionKey: "CHANGE_PLATFORM_POLICY", requesterId: user.id, status: "PENDING" },
        select: { id: true },
      });
      if (duplicate) throw conflict("You already have a pending platform policy approval request");
      const approvalRequest = await tx.approvalRequest.create({
        data: {
          workflowId: workflow.id,
          actionKey: "CHANGE_PLATFORM_POLICY",
          requesterId: user.id,
          payload: {
            key: body.key,
            expectedRevision: body.expectedRevision,
            kind: body.kind,
            resource: body.resource,
            mode: body.mode,
            rules: body.rules,
            approvalUserId: body.rules.approvalUserId,
          } as Prisma.InputJsonValue,
          reason: body.reason,
        },
      });
      await controlAudit(tx, user.id, null, "ADMIN_PLATFORM_POLICY_APPROVAL_REQUESTED", approvalRequest.id, {
        key: body.key,
        expectedRevision: body.expectedRevision,
        resource: body.resource,
        mode: body.mode,
        approverId: body.rules.approvalUserId,
        reason: body.reason,
      });
      return { approvalRequest };
    }
    const policy = await tx.platformPolicy.create({ data: { key: body.key, revision: body.expectedRevision + 1, resource: body.resource, kind: body.kind, mode: body.mode, rules: body.rules, reason: body.reason, createdById: user.id } });
    await controlAudit(tx, user.id, null, "ADMIN_PLATFORM_POLICY_CHANGED", policy.id, { key: policy.key, revision: policy.revision, before: current ? { mode: current.mode, rules: current.rules } : {}, after: { mode: policy.mode, rules: policy.rules }, reason: body.reason });
    if (body.kind === "FEATURE" && ["DISABLED", "MAINTENANCE", "INVITATION_ONLY"].includes(body.mode)) {
      const userWhere = platformPolicyUserWhere(body.rules);
      const affectedUsers = userWhere ? await tx.user.findMany({ where: userWhere, select: { id: true }, take: 10000 }) : [];
      await tx.notification.createMany({
        data: affectedUsers.map((affected) => ({
          userId: affected.id,
          type: "SYSTEM" as const,
          title: "Service availability change",
          body: platformPolicyNotificationBody(body.resource, body.mode, body.rules),
          href: "/notifications",
        })),
        skipDuplicates: true,
      });
    }
    return policy;
  });
  return NextResponse.json({ result }, { status: 201 });
});
