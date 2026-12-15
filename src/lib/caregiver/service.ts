import type { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { loadReleasedEntries } from "@/lib/case-file/entries";
import {
  assertCanAccept, assertCanInvite, assertCanRevoke, effectiveStatus, expiryFromDays, filterByScopes,
  grantAllowsAccess, normalizeEmail, scopeOfEntry, validateScopes, type AcceptingUser,
} from "./rules";

/**
 * Authorised-representative access (blueprint §5, FR-013). Every transition writes an append-only event;
 * every read re-checks the grant (active, accepted, unexpired) at the moment of the request, so expiry and
 * revocation take effect immediately with no background job.
 */
type Tx = Prisma.TransactionClient;

const event = (tx: Tx, grantId: string, patientId: string, eventType: "INVITED" | "ACCEPTED" | "DECLINED" | "REVOKED" | "VIEWED", actorUserId: string, details?: Prisma.InputJsonValue) =>
  tx.caregiverGrantEvent.create({ data: { grantId, patientId, eventType, actorUserId, details }, select: { id: true } });

export interface Invitation {
  email: string;
  relationship: string;
  scopes: readonly string[];
  days: number;
}

export async function inviteCaregiver(patient: { id: string }, patientUser: { id: string; email: string }, input: Invitation, now = new Date()) {
  const scopes = validateScopes(input.scopes);
  const expiresAt = expiryFromDays(input.days, now);
  const granteeEmail = normalizeEmail(input.email);
  return prisma.$transaction(async (tx) => {
    const open = await tx.caregiverGrant.findMany({
      where: { patientId: patient.id, status: { in: ["PENDING", "ACTIVE"] }, expiresAt: { gt: now } },
      select: { granteeEmail: true },
    });
    assertCanInvite({ patientUserEmail: patientUser.email, granteeEmail, openGrants: open.length });
    if (open.some((g) => g.granteeEmail === granteeEmail)) throw conflict("This person already has access or a pending invitation; revoke it first to change what they can see");
    const grant = await tx.caregiverGrant.create({
      data: { patientId: patient.id, granteeEmail, relationship: input.relationship.trim(), scopes, expiresAt, createdById: patientUser.id },
    });
    await event(tx, grant.id, patient.id, "INVITED", patientUser.id, { scopes, expiresAt: expiresAt.toISOString() });
    return grant;
  });
}

export async function listGrantsForPatient(patientId: string, now = new Date()) {
  const grants = await prisma.caregiverGrant.findMany({
    where: { patientId },
    orderBy: { invitedAt: "desc" },
    take: 100,
    include: { events: { orderBy: { createdAt: "desc" }, take: 20, select: { eventType: true, actorUserId: true, createdAt: true } } },
  });
  return grants.map((g) => ({ ...g, effectiveStatus: effectiveStatus(g, now) }));
}

export async function revokeGrant(patient: { id: string }, actorUserId: string, grantId: string, reason: string | undefined, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const grant = await tx.caregiverGrant.findFirst({ where: { id: grantId, patientId: patient.id } });
    if (!grant) throw notFound("Grant not found");
    assertCanRevoke(grant);
    const revoked = await tx.caregiverGrant.update({ where: { id: grantId }, data: { status: "REVOKED", revokedAt: now, revokedReason: reason?.trim() || null } });
    await event(tx, grantId, patient.id, "REVOKED", actorUserId, reason ? { reason } : undefined);
    return revoked;
  });
}

/** Invitations addressed to this account's email that are still waiting. */
export async function pendingInvitationsFor(user: AcceptingUser, now = new Date()) {
  const rows = await prisma.caregiverGrant.findMany({
    where: { granteeEmail: normalizeEmail(user.email), status: "PENDING", expiresAt: { gt: now } },
    orderBy: { invitedAt: "desc" },
    take: 50,
    select: { id: true, relationship: true, scopes: true, expiresAt: true, invitedAt: true, patient: { select: { firstName: true, lastName: true } } },
  });
  return rows;
}

export async function answerInvitation(user: AcceptingUser, grantId: string, decision: "ACCEPT" | "DECLINE", now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const grant = await tx.caregiverGrant.findUnique({ where: { id: grantId }, include: { patient: { select: { userId: true } } } });
    // A stranger gets "not found", never a hint that the invitation exists for someone else.
    if (!grant || normalizeEmail(grant.granteeEmail) !== normalizeEmail(user.email)) throw notFound("Invitation not found");
    assertCanAccept({ ...grant, patientUserId: grant.patient.userId }, user, now);
    const updated = await tx.caregiverGrant.update({
      where: { id: grantId },
      data: decision === "ACCEPT"
        ? { status: "ACTIVE", granteeUserId: user.id, respondedAt: now }
        : { status: "DECLINED", respondedAt: now },
    });
    await event(tx, grantId, grant.patientId, decision === "ACCEPT" ? "ACCEPTED" : "DECLINED", user.id);
    return updated;
  });
}

/** Patients this account may currently view, with what each has chosen to share. */
export async function patientsICareFor(userId: string, now = new Date()) {
  const grants = await prisma.caregiverGrant.findMany({
    where: { granteeUserId: userId, status: "ACTIVE", expiresAt: { gt: now } },
    orderBy: { invitedAt: "desc" },
    take: 50,
    select: { id: true, relationship: true, scopes: true, expiresAt: true, patientId: true, patient: { select: { firstName: true, lastName: true } } },
  });
  return grants;
}

/** The grant that lets this account view this patient right now, or "not found". */
async function activeGrant(userId: string, patientId: string, now: Date) {
  const grant = await prisma.caregiverGrant.findFirst({
    where: { granteeUserId: userId, patientId, status: "ACTIVE", expiresAt: { gt: now } },
    select: { id: true, status: true, expiresAt: true, granteeUserId: true, scopes: true, patient: { select: { id: true, firstName: true, lastName: true } } },
  });
  if (!grant || !grantAllowsAccess(grant, now)) throw notFound("Record not found");
  return grant;
}

/** Which entries open as a file, and how. Everything else shows as a summary row only. */
export function openableKind(kind: string): "pdf" | "file" | "detail" | null {
  if (kind === "document") return "pdf";
  if (kind === "media") return "file";
  return kind === "lab" || kind === "consultation" || kind === "prescription" ? "detail" : null;
}

/**
 * Decides whether this representative may open one specific released item. The item must be in the
 * released case file (the same loader the patient uses, so release rules cannot diverge) AND in a section
 * the patient chose to share. Anything else is "not found".
 */
export type CaregiverItemKind = "document" | "media" | "lab" | "consultation" | "prescription";

export async function authorizeCaregiverItem(user: { id: string }, patientId: string, kind: CaregiverItemKind, itemId: string, now = new Date()) {
  const grant = await activeGrant(user.id, patientId, now);
  const entries = await loadReleasedEntries(patientId);
  const entry = entries.find((e) => e.kind === kind && e.id === itemId);
  if (!entry || !grant.scopes.includes(scopeOfEntry(entry))) throw notFound("Record not found");
  return { grant, entry };
}

/**
 * The released case file as one representative may see it: only the sections the patient chose, only while
 * the grant is accepted, unexpired and unrevoked. A missing or ended grant is "not found", never "forbidden",
 * so the response does not confirm that a patient exists.
 */
export async function caregiverCaseFile(user: { id: string; role: Role }, patientId: string, req?: Request, now = new Date()) {
  const grant = await activeGrant(user.id, patientId, now);

  const all = await loadReleasedEntries(patientId);
  const entries = filterByScopes(all, grant.scopes).map((e) => ({
    id: e.id, kind: e.kind, title: e.title, section: scopeOfEntry(e), statusLabel: e.statusLabel,
    author: e.author ?? null, department: e.department ?? null, date: e.date, opens: openableKind(e.kind),
  }));

  await prisma.caregiverGrantEvent.create({ data: { grantId: grant.id, patientId, eventType: "VIEWED", actorUserId: user.id, details: { entries: entries.length } } });
  await writeAudit({
    userId: user.id, actorRole: user.role, patientId, action: "CAREGIVER_CASE_FILE_VIEWED", resourceType: "Patient", resourceId: patientId,
    details: { grantId: grant.id, scopes: grant.scopes, entries: entries.length }, req,
  });
  return { patient: { firstName: grant.patient.firstName, lastName: grant.patient.lastName }, sharedSections: grant.scopes, expiresAt: grant.expiresAt, entries };
}

/**
 * One released lab result, consultation or prescription, limited to the fields the patient themselves is shown
 * for it (nothing from clinical notes, differentials, vitals, AI analysis or internal remarks).
 */
export async function caregiverRecordDetail(user: { id: string; role: Role }, patientId: string, kind: "lab" | "consultation" | "prescription", itemId: string, req?: Request, now = new Date()) {
  const { grant } = await authorizeCaregiverItem(user, patientId, kind, itemId, now);
  let detail: Record<string, unknown>;

  if (kind === "lab") {
    const r = await prisma.labResult.findFirst({
      where: { id: itemId, patientId, status: "VERIFIED" },
      select: { panelType: true, testDate: true, labName: true, values: { orderBy: { name: "asc" }, select: { name: true, value: true, unit: true, refLow: true, refHigh: true, flag: true } } },
    });
    if (!r) throw notFound("Record not found");
    detail = { kind, title: r.panelType, date: r.testDate, source: r.labName, values: r.values };
  } else if (kind === "consultation") {
    const c = await prisma.consultation.findFirst({
      where: { id: itemId, patientId, status: "FINALIZED" },
      select: { chiefComplaint: true, diagnosis: true, treatmentPlan: true, recommendations: true, finalizedAt: true, revision: true, amendedAt: true, doctor: { select: { user: { select: { name: true } } } } },
    });
    if (!c) throw notFound("Record not found");
    detail = { kind, title: c.chiefComplaint || "Consultation report", date: c.finalizedAt, doctor: c.doctor.user.name, diagnosis: c.diagnosis, plan: c.treatmentPlan, advice: c.recommendations, revision: c.revision, amendedAt: c.amendedAt };
  } else {
    const p = await prisma.prescription.findFirst({
      where: { id: itemId, patientId },
      select: {
        issuedAt: true, status: true, notes: true, doctor: { select: { user: { select: { name: true } } } },
        items: { orderBy: { sortOrder: "asc" }, select: { drugName: true, strength: true, formulation: true, dose: true, route: true, frequency: true, frequencyText: true, duration: true, schedule: true } },
      },
    });
    if (!p) throw notFound("Record not found");
    detail = { kind, title: "Prescription", date: p.issuedAt, doctor: p.doctor.user.name, status: p.status, notes: p.notes, items: p.items };
  }

  await prisma.caregiverGrantEvent.create({ data: { grantId: grant.id, patientId, eventType: "VIEWED", actorUserId: user.id, details: { kind, itemId } } });
  await writeAudit({
    userId: user.id, actorRole: user.role, patientId, action: "CAREGIVER_RECORD_VIEWED", resourceType: kind === "lab" ? "LabResult" : kind === "consultation" ? "Consultation" : "Prescription",
    resourceId: itemId, details: { grantId: grant.id }, req,
  });
  return detail;
}
