import type { User } from "@prisma/client";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { forbidden, badRequest } from "@/lib/errors";
import { facilityIdFromCookieHeader, membershipState } from "@/lib/facility-membership";
import {
  CENTRAL_PATIENT_RECORD_MODULES,
  effectivePolicyRevisions,
  isServiceWorkspacePath,
  modulesForPath,
  policyAllows,
  serviceResourceForAccountType,
  serviceResourceForFacilityType,
  type PolicyContext,
} from "./policy";

export function freshMfa(fva: unknown): boolean {
  return Array.isArray(fva) && typeof fva[0] === "number" && typeof fva[1] === "number"
    && fva[0] >= 0 && fva[0] <= 15 && fva[1] >= 0 && fva[1] <= 10;
}
export async function requireSuperAdmin(user: User) {
  if (user.role !== "ADMIN" || user.status !== "ACTIVE" || user.deletedAt) throw forbidden("Super Administrator authorization required");
  const grant = await prisma.superAdminGrant.findUnique({ where: { userId: user.id } });
  if (!grant || grant.revokedAt || (grant.expiresAt && grant.expiresAt <= new Date())) throw forbidden("Explicit Super Administrator grant required");
  const session = await auth();
  if (!freshMfa(session.sessionClaims?.fva)) throw forbidden("Fresh multi-factor authentication required. Reauthenticate with MFA before using master control.");
  return grant;
}

export async function policyContext(user: User, facilityId?: string): Promise<PolicyContext> {
  let facilityType: string | null = null;
  let facilityRole: string | null = null;
  if (facilityId) {
    const membership = await prisma.facilityStaff.findFirst({ where: { userId: user.id, facilityId, status: "ACTIVE" }, select: { facilityRole: true, facility: { select: { kind: true } } } });
    if (!membership) throw forbidden("Active membership required for this facility");
    facilityType = membership.facility.kind;
    facilityRole = membership.facilityRole;
  }
  const subscription = facilityId ? null : await prisma.doctorSubscription.findFirst({ where: { doctor: { userId: user.id }, status: "ACTIVE", currentPeriodEnd: { gt: new Date() } }, select: { planId: true } });
  return { accountType: user.accountType, role: user.role, country: user.country, facilityId, facilityType, facilityRole, subscriptionPlanId: subscription?.planId };
}

export async function assertPlatformPolicy(user: User, kind: string, resource: string, action: string, facilityId?: string) {
  await assertPlatformPolicies(user, kind, [resource], action, facilityId);
}

async function assertPlatformPolicies(user: User, kind: string, resources: string[], action: string, facilityId?: string) {
  if (!resources.length) return;
  const policies = await prisma.platformPolicy.findMany({
    where: { kind, resource: { in: [...new Set([...resources, "*"])] } }, orderBy: { revision: "desc" },
  });
  if (!policies.length) return;
  const context = await policyContext(user, facilityId);
  if (effectivePolicyRevisions(policies).some((p) => !policyAllows(p, context, action))) throw forbidden("Access restricted by platform policy. Check your role, subscription or availability dates.");
}

export async function assertServicePolicy(user: User, action: string, facilityId?: string) {
  let resource = serviceResourceForAccountType(user.accountType);
  if (facilityId) {
    const facility = await prisma.labStaffProfile.findUnique({ where: { id: facilityId }, select: { kind: true } });
    resource = serviceResourceForFacilityType(facility?.kind);
  }
  if (resource) await assertPlatformPolicy(user, "FEATURE", resource, action, facilityId);
}

export function policyActionForRequest(path: string, method: string, bodyAction?: string, downloadRequested = false) {
  const normalizedPath = path.toLowerCase();
  const normalizedBodyAction = bodyAction?.toLowerCase();
  if (method === "GET" || method === "HEAD") {
    if (/\/(pdf|download|export|files?)(\/|$)/.test(normalizedPath) || downloadRequested) return "DOWNLOAD";
    if (/\/print(\/|$)/.test(normalizedPath)) return "PRINT";
    return "VIEW";
  }
  if (normalizedBodyAction === "sign" || /\/sign(\/|$)/.test(normalizedPath)) return "SIGN";
  if (["approve", "finalize", "review", "release", "verify"].includes(normalizedBodyAction ?? "")
    || /\/(approve|finalize|review|release|verify)(\/|$)/.test(normalizedPath)) return "APPROVE";
  return method === "POST" ? "CREATE" : "EDIT";
}

export async function enforceRequestPolicy(user: User, req: Request, selectedFacilityId?: string, selectedFacilityType?: string) {
  const path = new URL(req.url).pathname;
  // Policy administration must remain reachable so restrictions can be reversed.
  if (path.startsWith("/api/admin/")) return;
  const featureModules = modulesForPath(path);
  if (!featureModules.length && !isServiceWorkspacePath(path)) return;
  const explicitFacility = new URL(req.url).searchParams.get("facilityId") ?? req.headers.get("x-facility-id") ?? undefined;
  let facilityId = selectedFacilityId ?? explicitFacility;
  let facilityType = selectedFacilityType;
  if (!selectedFacilityId && path.startsWith("/api/facility/")) {
    const memberships = await prisma.facilityStaff.findMany({
      where: { userId: user.id },
      select: { id: true, status: true, accessLevel: true, accessStartsAt: true, accessExpiresAt: true, facility: { select: { id: true, kind: true } } },
    });
    const active = memberships.filter((membership) => membershipState(membership) === "ACTIVE");
    const remembered = facilityIdFromCookieHeader(req.headers.get("cookie"));
    const selected = explicitFacility
      ? active.find((membership) => membership.id === explicitFacility || membership.facility.id === explicitFacility)
      : active.length === 1 ? active[0] : active.find((membership) => membership.facility.id === remembered);
    if (selected) {
      facilityId = selected.facility.id;
      facilityType = selected.facility.kind ?? undefined;
    }
  }
  const requestBody = req.method === "POST" || req.method === "PATCH"
    ? await req.clone().json().catch(() => null) as { action?: string } | null
    : null;
  const action = policyActionForRequest(
    path,
    req.method,
    requestBody?.action,
    new URL(req.url).searchParams.get("download") === "1"
      || (path.includes("/workspace/documents") && new URL(req.url).searchParams.has("id"))
      || (path.startsWith("/api/patient/media/") && req.method === "GET"),
  );
  if (facilityId && !facilityType) {
    const facility = await prisma.labStaffProfile.findUnique({ where: { id: facilityId }, select: { kind: true } });
    facilityType = facility?.kind ?? undefined;
  }
  const serviceResource = facilityType
    ? serviceResourceForFacilityType(facilityType)
    : serviceResourceForAccountType(user.accountType);
  const resources = [
    ...(serviceResource ? [serviceResource] : []),
    ...featureModules,
    ...(featureModules.some((module) => CENTRAL_PATIENT_RECORD_MODULES.includes(module as typeof CENTRAL_PATIENT_RECORD_MODULES[number])) ? ["CENTRAL_PATIENT_RECORD"] : []),
  ];
  await assertPlatformPolicies(user, "FEATURE", resources, action, facilityId);
  if (!featureModules.length) return;
  if (featureModules.includes("CLINICAL_DOCUMENTS") || featureModules.includes("DOCUMENT_TEMPLATES") || path.startsWith("/api/files/") || path.startsWith("/api/patient/media/")) {
    let documentAction = action;
    let resource = "*";
    if (req.method === "POST" || req.method === "PATCH") {
      const body = requestBody as { action?: string; templateId?: string } | null;
      if (body?.action === "sign") documentAction = "SIGN";
      if (["approve", "finalize", "review"].includes(body?.action ?? "")) documentAction = "APPROVE";
      if (body?.templateId && /^[0-9a-f-]{36}$/i.test(body.templateId)) {
        const template = await prisma.clinicalDocumentTemplate.findUnique({ where: { id: body.templateId }, select: { code: true } });
        if (template) resource = template.code;
      }
    }
    const documentId = path.match(/\/(?:documents|clinical-documents|hospital-documents)\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
    if (documentId && /(?:clinical-documents|his\/documents|hospital-documents)/.test(path)) {
      const doc = await prisma.clinicalDocument.findUnique({ where: { id: documentId }, select: { templateVersion: { select: { template: { select: { code: true } } } } } });
      if (doc) resource = doc.templateVersion.template.code;
    }
    if (resource !== "*") await assertPlatformPolicy(user, "DOCUMENT", resource, documentAction, facilityId);
    else {
      // Fail closed for list/export/batch/legacy paths lacking a template identity:
      // never leak restricted records through a collection or alternate file endpoint.
      const all = await prisma.platformPolicy.findMany({ where: { kind: "DOCUMENT" }, orderBy: { revision: "desc" } });
      if (all.length) {
        const context = await policyContext(user, facilityId);
        if (effectivePolicyRevisions(all).some((p) => !policyAllows(p, context, documentAction))) throw forbidden("Document collection restricted by platform policy. Request an individually authorized document.");
      }
    }
  }
}

export function confirmSensitive(input: { confirmation: string; reason: string }, expected: string) {
  if (input.confirmation !== expected || input.reason.trim().length < 15) throw badRequest(`Type ${expected} and provide a reason of at least 15 characters`);
}
