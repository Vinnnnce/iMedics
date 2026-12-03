import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface RegisterParams {
  status: "ACTIVE" | "DISCHARGED" | "TRANSFERRED" | "CANCELLED" | "ALL";
  departmentId?: string;
  subdepartmentId?: string;
  wardId?: string;
  from?: Date;
  to?: Date;
  q?: string;
  limit: number;
}

export async function wardIdsForDepartment(facilityId: string, departmentId: string) {
  const children = await prisma.facilityDepartment.findMany({
    where: { facilityId, parentId: departmentId },
    select: { id: true },
  });
  const ids = [departmentId, ...children.map((c) => c.id)];
  const wards = await prisma.ward.findMany({ where: { facilityId, departmentId: { in: ids } }, select: { id: true } });
  return wards.map((w) => w.id);
}

export const ageFrom = (dob: Date) =>
  Math.max(0, Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000)));

/** The patient register shared by the census API, exports and the print view. */
export async function loadRegister(facilityId: string, q: RegisterParams) {
  const where: Prisma.AdmissionWhereInput = { facilityId };
  if (q.status !== "ALL") where.status = q.status;
  if (q.from || q.to) {
    where.admissionDate = { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) };
  }
  if (q.q) {
    where.patient = {
      OR: [
        { firstName: { contains: q.q, mode: "insensitive" } },
        { lastName: { contains: q.q, mode: "insensitive" } },
        { caseNumber: { contains: q.q, mode: "insensitive" } },
        { phone: { contains: q.q } },
      ],
    };
  }
  let wardIds: string[] | null = null;
  if (q.subdepartmentId) wardIds = await wardIdsForDepartment(facilityId, q.subdepartmentId);
  else if (q.departmentId) wardIds = await wardIdsForDepartment(facilityId, q.departmentId);
  if (wardIds) where.currentWardId = { in: wardIds };
  if (q.wardId) where.currentWardId = q.wardId;

  const admissions = await prisma.admission.findMany({
    where,
    orderBy: [{ admissionDate: "desc" }],
    take: q.limit,
    select: {
      id: true, status: true, admissionDate: true, dischargeDate: true, disposition: true,
      ward: true, bed: true, reason: true, workingDiagnosis: true, diagnosisName: true, updatedAt: true,
      patient: {
        select: {
          id: true, caseNumber: true, firstName: true, lastName: true, middleName: true,
          gender: true, dateOfBirth: true, phone: true, insurance: true, bloodGroup: true,
        },
      },
      admittingDoctor: { select: { specialty: true, user: { select: { name: true } } } },
      currentWard: { select: { id: true, name: true, departmentId: true, department: { select: { id: true, name: true } } } },
      currentBed: { select: { id: true, label: true } },
      encounter: { select: { id: true, encounterNumber: true, type: true, status: true } },
      nurseAssignments: { where: { status: "ACTIVE" }, take: 2, select: { nurse: { select: { id: true, fullName: true } } } },
      operations: {
        orderBy: { scheduledStart: "desc" },
        take: 5,
        select: { id: true, operationNumber: true, name: true, status: true, scheduledStart: true, actualEnd: true },
      },
    },
  });

  return admissions.map((a) => {
    const insurance = (a.patient.insurance ?? null) as { type?: string; provider?: string } | null;
    return {
      ...a,
      age: ageFrom(a.patient.dateOfBirth),
      department: a.currentWard?.department?.name ?? null,
      departmentId: a.currentWard?.departmentId ?? null,
      wardName: a.currentWard?.name ?? a.ward ?? null,
      bedLabel: a.currentBed?.label ?? a.bed ?? null,
      nurse: a.nurseAssignments[0]?.nurse.fullName ?? null,
      insuranceType: insurance?.type ?? null,
      admissionType: a.encounter?.type ?? "INPATIENT",
      manipulations: a.operations.map((o) => ({
        id: o.id, operationNumber: o.operationNumber, name: o.name, status: o.status,
        performedAt: o.actualEnd ?? o.scheduledStart,
      })),
    };
  });
}

export type RegisterRow = Awaited<ReturnType<typeof loadRegister>>[number];
