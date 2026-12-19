import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { ageYears, isBedRace, nextBedState, placementViolations, REASON_REQUIRED, type BedAction, type BedState } from "@/lib/his/beds";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import {
  admissionDepartmentFilter,
  assertWardInDepartmentScope,
  wardsInDepartmentScope,
} from "@/lib/organization/department-scope";

/**
 * PATCH /api/facility/his/beds/[id] — bed lifecycle transitions.
 *
 * Statuses: AVAILABLE → RESERVED (hold for an admission) → OCCUPIED
 * (admission placed) → CLEANING (after discharge) → AVAILABLE.
 * MAINTENANCE and ISOLATION are manual blocks with reasons.
 */

const schema = z.object({
  action: z.enum([
    "RESERVE", "CANCEL_RESERVATION", "OCCUPY", "RELEASE", "MARK_CLEANED", "BLOCK", "BLOCK_MAINTENANCE", "BLOCK_ISOLATION", "OUT_OF_SERVICE", "UNBLOCK",
  ]),
  admissionId: z.string().uuid().optional(),
  reason: z.string().trim().max(200).optional(),
  /** Clinician-documented reason to place despite suitability warnings (gender/age/isolation/capability). */
  overrideReason: z.string().trim().min(5).max(300).optional(),
  needsIsolation: z.boolean().optional(),
  requiredCapabilities: z.array(z.string().trim().max(40)).max(12).optional(),
});

export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const departmentIds = access.departmentIds ?? null;
  const departmentWards = await wardsInDepartmentScope(access.facility.id, departmentIds);

  const bed = await prisma.bed.findFirst({
    where: { id, facilityId: access.facility.id },
    include: { currentAdmission: { select: { id: true, status: true, patientId: true } } },
  });
  if (!bed) throw notFound("Bed not found");
  await assertWardInDepartmentScope(access.facility.id, departmentIds, bed.wardId);
  const admissionScope = admissionDepartmentFilter(departmentWards);

  const now = new Date();

  // One state machine for every action: illegal transitions are rejected before anything is written.
  const transition = nextBedState(bed.status as BedState, body.action as BedAction);
  if (!transition.ok) throw conflict(transition.message);
  if ((REASON_REQUIRED as readonly string[]).includes(body.action) && !body.reason) throw badRequest("A reason is required for this action");
  /** Append the immutable movement/state record in the same transaction as the change. */
  const recordEvent = (tx: Pick<typeof prisma, "bedEvent">, admissionId: string | null) =>
    tx.bedEvent.create({
      data: {
        facilityId: access.facility.id, bedId: id, admissionId, action: body.action, fromStatus: bed.status,
        toStatus: transition.to, reason: body.reason ?? body.overrideReason ?? null, actorId: user.id,
      },
    });

  switch (body.action) {
    case "CANCEL_RESERVATION": {
      await prisma.$transaction(async (tx) => {
        await tx.bed.update({ where: { id }, data: { status: "AVAILABLE", reservedForAdmissionId: null, reservedUntil: null } });
        await recordEvent(tx, bed.reservedForAdmissionId ?? null);
      });
      break;
    }
    case "RESERVE": {
      if (!body.admissionId) throw badRequest("admissionId is required to reserve a bed");
      if (bed.status !== "AVAILABLE") throw conflict(`Bed is ${bed.status}, not AVAILABLE`);
      const admission = await prisma.admission.findFirst({
        where: { id: body.admissionId, facilityId: access.facility.id, status: "ACTIVE", ...admissionScope },
        select: { id: true },
      });
      if (!admission) throw notFound("Active admission not found");
      await prisma.$transaction(async (tx) => {
        await tx.bed.update({
          where: { id },
          data: { status: "RESERVED", reservedForAdmissionId: admission.id, reservedUntil: new Date(now.getTime() + 2 * 3_600_000) },
        });
        await recordEvent(tx, admission.id);
      });
      break;
    }
    case "OCCUPY": {
      if (!body.admissionId) throw badRequest("admissionId is required to occupy a bed");
      const admission = await prisma.admission.findFirst({
        where: { id: body.admissionId, facilityId: access.facility.id, status: "ACTIVE", ...admissionScope },
        select: { id: true, currentBedId: true, currentWardId: true, patient: { select: { gender: true, dateOfBirth: true } } },
      });
      if (!admission) throw notFound("Active admission not found");
      if (bed.status === "OCCUPIED") throw conflict("Bed is already occupied");
      if (bed.status !== "RESERVED" && bed.status !== "AVAILABLE") throw conflict(`Bed is ${bed.status}`);
      // A bed reserved for someone else cannot be taken by another admission.
      if (bed.status === "RESERVED" && bed.reservedForAdmissionId && bed.reservedForAdmissionId !== admission.id) throw conflict("Bed is reserved for another patient");
      // Suitability: gender/age policy, ward status, isolation and capability. Warnings need a documented override.
      if (admission.patient) {
        const ward = await prisma.ward.findFirst({ where: { id: bed.wardId, facilityId: access.facility.id }, select: { genderPolicy: true, minAge: true, maxAge: true, status: true, isolationCapable: true } });
        const violations = placementViolations(
          { gender: admission.patient.gender, ageYears: admission.patient.dateOfBirth ? ageYears(admission.patient.dateOfBirth, now) : null, needsIsolation: body.needsIsolation, requiredCapabilities: body.requiredCapabilities },
          ward ?? {}, { capabilities: bed.capabilities, accessible: bed.accessible, status: bed.status },
        );
        if (violations.length && !body.overrideReason) throw conflict(`Placement not suitable: ${violations.join("; ")}. Provide an override reason to proceed.`);
      }

      try { await prisma.$transaction(async (tx) => {
        // Free the admission's previous bed, if any.
        if (admission.currentBedId) {
          await tx.bed.update({
            where: { id: admission.currentBedId },
            data: { status: "CLEANING", currentAdmissionId: null, cleanedAt: null },
          });
        }
        const fromWard = admission.currentWardId
          ? (await tx.ward.findUnique({ where: { id: admission.currentWardId }, select: { name: true } }))?.name
          : null;
        const toWard = (await tx.ward.findUnique({ where: { id: bed.wardId }, select: { name: true } }))?.name ?? "";
        await tx.bed.update({
          where: { id },
          data: {
            status: "OCCUPIED",
            currentAdmissionId: admission.id,
            reservedForAdmissionId: null,
            reservedUntil: null,
          },
        });
        await tx.admission.update({
          where: { id: admission.id },
          data: { currentWardId: bed.wardId, currentBedId: id, ward: toWard, bed: bed.label },
        });
        await tx.wardTransfer.create({
          data: {
            admissionId: admission.id,
            fromWard,
            toWard,
            fromBedId: admission.currentBedId,
            toBedId: id,
            actorId: user.id,
            transferredAt: now,
            reason: body.reason ?? "Bed assignment",
          },
        });
        await recordEvent(tx, admission.id);
      }); } catch (error) {
        // Another request took the bed (or this admission) first: report a clean conflict, never a 500.
        if (isBedRace(error)) throw conflict("Bed was just taken by another placement. Refresh the bed board.");
        throw error;
      }
      break;
    }
    case "RELEASE": {
      // Discharge: free the bed, send it to cleaning.
      const currentAdmission = bed.currentAdmission;
      if (bed.status !== "OCCUPIED" || !currentAdmission) throw conflict("Bed is not occupied");
      await prisma.$transaction(async (tx) => {
        await tx.admission.updateMany({
          where: { id: currentAdmission.id },
          data: { currentBedId: null, currentWardId: null },
        });
        await tx.bed.update({
          where: { id },
          data: { status: "CLEANING", currentAdmissionId: null, cleanedAt: null },
        });
        await recordEvent(tx, currentAdmission.id);
      });
      break;
    }
    case "MARK_CLEANED": {
      if (bed.status !== "CLEANING") throw conflict("Bed is not in CLEANING state");
      await prisma.$transaction(async (tx) => {
        await tx.bed.update({ where: { id }, data: { status: "AVAILABLE", cleanedAt: now } });
        await recordEvent(tx, null);
      });
      break;
    }
    case "BLOCK":
    case "BLOCK_MAINTENANCE":
    case "BLOCK_ISOLATION":
    case "OUT_OF_SERVICE": {
      await prisma.$transaction(async (tx) => {
        await tx.bed.update({
          where: { id },
          data: {
            status: transition.to, reservedForAdmissionId: null, reservedUntil: null,
            ...(body.action === "BLOCK_ISOLATION" ? { isolationReason: body.reason ?? "Infection control" } : { notes: body.reason ?? null }),
          },
        });
        await recordEvent(tx, null);
      });
      break;
    }
    case "UNBLOCK": {
      await prisma.$transaction(async (tx) => {
        await tx.bed.update({ where: { id }, data: { status: "AVAILABLE", isolationReason: null, notes: null } });
        await recordEvent(tx, null);
      });
      break;
    }
  }

  const updated = await prisma.bed.findUniqueOrThrow({
    where: { id },
    select: { id: true, label: true, status: true },
  });
  await auditHis(access, "BED_STATUS_CHANGED", "Bed", id, req, {
    details: { action: body.action, admissionId: body.admissionId ?? null },
  });
  return NextResponse.json({ bed: updated });
});
