import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { canTransition, detectConflicts, loadOverlapCandidates, safetyBlockers, OPERATION_STATUS_LABEL } from "@/lib/theatre/scheduling";
import { assertDepartmentInScope } from "@/lib/organization/department-scope";

const patchSchema = z.object({
  status: z.enum(["SCHEDULED", "CONFIRMED", "PATIENT_PREP", "IN_THEATRE", "IN_PROGRESS", "COMPLETED", "POSTOP_RECOVERY", "CANCELLED", "POSTPONED"]).optional(),
  note: z.string().trim().max(2000).optional(),
  reason: z.string().trim().max(1000).optional(),
  scheduledStart: z.coerce.date().optional(),
  expectedMinutes: z.number().int().min(5).max(1440).optional(),
  theatreId: z.string().uuid().nullish(),
  consentStatus: z.enum(["PENDING", "OBTAINED", "EMERGENCY_EXCEPTION", "REFUSED"]).optional(),
  preopAssessmentStatus: z.enum(["PENDING", "CLEARED", "COMPLETED", "FIT", "NOT_REQUIRED"]).optional(),
  bloodGroup: z.string().trim().max(8).optional(),
  rhesusFactor: z.string().trim().max(8).optional(),
  bloodGroupSource: z.string().trim().max(120).optional(),
  actualBloodLossMl: z.number().int().min(0).max(20000).nullish(),
  bloodBankConfirmed: z.boolean().optional(),
  bloodUnitsCrossmatched: z.number().int().min(0).max(50).optional(),
  postopDestination: z.string().trim().max(120).optional(),
  postopDiagnosis: z.string().trim().max(2000).optional(),
  postopNotes: z.string().trim().max(8000).optional(),
  complications: z.string().trim().max(4000).optional(),
  theatreNotes: z.string().trim().max(8000).optional(),
  overrideReason: z.string().trim().min(5).max(500).optional(),
});

async function requireOperation(id: string, facilityId: string, departmentIds: string[] | null) {
  const operation = await prisma.operation.findFirst({
    where: { id, facilityId, ...(departmentIds !== null ? { departmentId: { in: departmentIds } } : {}) },
    include: { team: true },
  });
  if (!operation) throw notFound("Operation not found");
  return operation;
}

// GET /api/facility/operations/[id] — full operation record with history.
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "VIEW_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const operation = await prisma.operation.findFirst({
    where: {
      id,
      facilityId: access.facility.id,
      ...(access.departmentIds !== null ? { departmentId: { in: access.departmentIds } } : {}),
    },
    include: {
      patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, bloodGroup: true, genotype: true } },
      admission: { select: { id: true, ward: true, bed: true, status: true, currentWard: { select: { name: true } }, currentBed: { select: { label: true } } } },
      theatre: true,
      team: { include: { staff: { select: { id: true, fullName: true, facilityRole: true, professionalTitle: true, specialty: true } } } },
      events: { orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true } } } },
    },
  });
  if (!operation) throw notFound("Operation not found");
  return NextResponse.json({ operation });
});

// PATCH /api/facility/operations/[id] — reschedule, document or transition.
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "MANAGE_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const data = await parseBody(req, patchSchema);
  const operation = await requireOperation(id, access.facility.id, access.departmentIds);

  const now = new Date();
  const update: Record<string, unknown> = {};
  const events: { status: "SCHEDULED" | "CONFIRMED" | "PATIENT_PREP" | "IN_THEATRE" | "IN_PROGRESS" | "COMPLETED" | "POSTOP_RECOVERY" | "CANCELLED" | "POSTPONED"; note: string }[] = [];

  // ---- reschedule ----
  const nextStart = data.scheduledStart ?? operation.scheduledStart;
  const nextMinutes = data.expectedMinutes ?? operation.expectedMinutes;
  const nextEnd = new Date(nextStart.getTime() + nextMinutes * 60_000);
  const rescheduling = Boolean(data.scheduledStart || data.expectedMinutes || data.theatreId !== undefined);
  if (rescheduling) {
    if (["COMPLETED", "CANCELLED"].includes(operation.status)) throw conflict("A finished operation cannot be rescheduled");
    const theatreId = data.theatreId === undefined ? operation.theatreId : data.theatreId;
    if (theatreId) {
      const theatre = await prisma.operationTheatre.findFirst({ where: { id: theatreId, facilityId: access.facility.id, active: true }, select: { id: true, departmentId: true } });
      if (!theatre) throw badRequest("That theatre is not available at your facility");
      assertDepartmentInScope(access.departmentIds, theatre.departmentId);
    }
    const candidates = await loadOverlapCandidates(access.facility.id, nextStart, nextEnd);
    const conflicts = detectConflicts({
      theatreId, start: nextStart, end: nextEnd,
      staffIds: operation.team.map((t) => t.staffId),
      equipment: operation.equipment,
      excludeOperationId: operation.id,
      candidates,
    });
    if (conflicts.length && !data.overrideReason) {
      return NextResponse.json({ error: "Scheduling conflicts detected", conflicts, requiresOverride: true }, { status: 409 });
    }
    Object.assign(update, {
      scheduledStart: nextStart,
      expectedMinutes: nextMinutes,
      expectedEnd: nextEnd,
      scheduledDate: new Date(Date.UTC(nextStart.getUTCFullYear(), nextStart.getUTCMonth(), nextStart.getUTCDate())),
      ...(data.theatreId !== undefined ? { theatreId } : {}),
      ...(data.overrideReason ? { overrideReason: data.overrideReason } : {}),
    });
  }

  // ---- clinical / documentation fields ----
  for (const key of [
    "consentStatus", "preopAssessmentStatus", "bloodGroup", "rhesusFactor", "bloodGroupSource",
    "actualBloodLossMl", "bloodBankConfirmed", "bloodUnitsCrossmatched", "postopDestination",
    "postopDiagnosis", "postopNotes", "complications", "theatreNotes",
  ] as const) {
    if (data[key] !== undefined) update[key] = data[key];
  }

  // ---- status transition ----
  if (data.status && data.status !== operation.status) {
    if (!canTransition(operation.status, data.status)) {
      throw conflict(`Cannot move an operation from ${OPERATION_STATUS_LABEL[operation.status]} to ${OPERATION_STATUS_LABEL[data.status]}`);
    }
    if (["CANCELLED", "POSTPONED"].includes(data.status) && !data.reason) {
      throw badRequest(`A reason is required to ${data.status === "CANCELLED" ? "cancel" : "postpone"} an operation`);
    }
    if (data.status === "IN_THEATRE") {
      const blockers = safetyBlockers({
        consentStatus: (update.consentStatus as string) ?? operation.consentStatus,
        preopAssessmentStatus: (update.preopAssessmentStatus as string) ?? operation.preopAssessmentStatus,
        transfusionRequired: operation.transfusionRequired,
        bloodBankConfirmed: (update.bloodBankConfirmed as boolean) ?? operation.bloodBankConfirmed,
        bloodUnitsRequested: operation.bloodUnitsRequested,
        bloodUnitsCrossmatched: (update.bloodUnitsCrossmatched as number) ?? operation.bloodUnitsCrossmatched,
        bloodGroup: (update.bloodGroup as string) ?? operation.bloodGroup,
        urgency: operation.urgency,
      });
      if (blockers.length) {
        return NextResponse.json({ error: "Patient safety checks failed", blockers }, { status: 409 });
      }
      update.actualStart = operation.actualStart ?? now;
      update.consentStatus = update.consentStatus ?? operation.consentStatus;
    }
    if (data.status === "IN_PROGRESS" && !operation.actualStart) update.actualStart = now;
    if (data.status === "COMPLETED") {
      update.actualEnd = now;
      if (!operation.actualStart) update.actualStart = now;
    }
    if (data.status === "CANCELLED") update.cancellationReason = data.reason;
    if (data.status === "POSTPONED") update.postponedReason = data.reason;
    if (data.status === "SCHEDULED" && operation.status === "POSTPONED") {
      update.postponedReason = null;
    }
    update.status = data.status;
    events.push({ status: data.status, note: data.note ?? data.reason ?? `Status changed to ${OPERATION_STATUS_LABEL[data.status]}` });
  } else if (data.note) {
    events.push({ status: operation.status, note: data.note });
  }

  if (!Object.keys(update).length && !events.length) throw badRequest("Nothing to update");

  const result = await prisma.$transaction(async (tx) => {
    if (update.status === "COMPLETED" || update.status === "CANCELLED") {
      if (operation.theatreId) {
        await tx.operationTheatre.update({ where: { id: operation.theatreId }, data: { status: update.status === "COMPLETED" ? "CLEANING" : "AVAILABLE" } });
      }
    }
    for (const event of events) {
      await tx.operationStatusEvent.create({ data: { operationId: id, actorId: user.id, status: event.status, note: event.note } });
    }
    return tx.operation.update({ where: { id }, data: update, select: { id: true, status: true, actualStart: true, actualEnd: true, scheduledStart: true, expectedEnd: true } });
  });

  await writeAudit({
    userId: user.id, actorRole: user.role, action: "OPERATION_UPDATED", resourceType: "Operation",
    resourceId: id, facilityId: access.facility.id,
    details: { status: result.status, previousStatus: operation.status, rescheduled: rescheduling, reason: data.reason ?? null },
    req,
  });

  return NextResponse.json({ operation: result });
});

// DELETE is deliberately unsupported: operations are cancelled with a reason,
// never erased, so the surgical record stays auditable.
export const DELETE = withAuth<{ id: string }>(null, async () => {
  throw forbidden("Operations cannot be deleted. Cancel the operation with a reason instead.");
});
