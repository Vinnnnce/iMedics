import type { FacilityStaffRole, Prisma } from "@prisma/client";
import { notFound } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export async function activeAppointmentDepartmentIds(
  facilityId: string,
  staffId: string,
  now = new Date(),
): Promise<string[]> {
  const appointments = await prisma.staffAppointment.findMany({
    where: {
      facilityId,
      staffId,
      effectiveAt: { lte: now },
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      staff: { facilityId, status: "ACTIVE" },
      position: { facilityId, active: true, departmentId: { not: null } },
    },
    select: { position: { select: { departmentId: true } } },
  });
  const candidateIds = [...new Set(appointments
    .map((appointment) => appointment.position.departmentId)
    .filter((id): id is string => Boolean(id)))];
  if (!candidateIds.length) return [];

  const departments = await prisma.facilityDepartment.findMany({
    where: { facilityId, active: true, archivedAt: null },
    select: { id: true, parentId: true },
  });
  const activeById = new Map(departments.map((department) => [department.id, department]));
  const scope = new Set(candidateIds.filter((id) => activeById.has(id)));
  let frontier = [...scope];
  while (frontier.length) {
    const children = departments
      .filter((department) => department.parentId !== null && frontier.includes(department.parentId) && !scope.has(department.id))
      .map((department) => department.id);
    children.forEach((id) => scope.add(id));
    frontier = children;
  }
  return [...scope];
}

export function effectiveDepartmentScope(input: {
  role: FacilityStaffRole;
  accessLevel: string;
  assignedDepartmentIds: readonly string[];
  appointmentDepartmentIds: readonly string[];
}): string[] | null {
  if (input.role === "DEPARTMENT_HEAD") {
    return input.accessLevel === "NONE" || input.accessLevel === "LIMITED"
      ? []
      : [...new Set(input.appointmentDepartmentIds)];
  }
  if (input.accessLevel === "DEPARTMENT" || input.accessLevel === "EXTENDED") {
    return [...new Set(input.assignedDepartmentIds)];
  }
  return null;
}

export function effectiveDepartmentAccessLevel<T extends string>(role: FacilityStaffRole, accessLevel: T): T | "DEPARTMENT" {
  return role === "DEPARTMENT_HEAD" && accessLevel !== "NONE" && accessLevel !== "LIMITED"
    ? "DEPARTMENT"
    : accessLevel;
}

export function assertDepartmentInScope(
  departmentIds: readonly string[] | null,
  departmentId: string | null | undefined,
): void {
  if (departmentIds !== null && (!departmentId || !departmentIds.includes(departmentId))) {
    throw notFound("Department not found");
  }
}

export async function wardsInDepartmentScope(
  facilityId: string,
  departmentIds: readonly string[] | null,
): Promise<{ id: string; name: string }[] | null> {
  if (departmentIds === null) return null;
  if (!departmentIds.length) return [];
  return prisma.ward.findMany({
    where: { facilityId, departmentId: { in: [...departmentIds] } },
    select: { id: true, name: true },
  });
}

export function admissionDepartmentFilter(
  wards: readonly { id: string; name: string }[] | null,
): Prisma.AdmissionWhereInput {
  if (wards === null) return {};
  if (!wards.length) return { id: { in: [] } };
  return {
    OR: [
      { currentWardId: { in: wards.map((ward) => ward.id) } },
      { currentWardId: null, ward: { in: wards.map((ward) => ward.name) } },
    ],
  };
}

export async function assertWardInDepartmentScope(
  facilityId: string,
  departmentIds: readonly string[] | null,
  wardId: string | null | undefined,
): Promise<void> {
  if (departmentIds === null) return;
  const ward = wardId && await prisma.ward.findFirst({
    where: { id: wardId, facilityId, departmentId: { in: [...departmentIds] } },
    select: { id: true },
  });
  if (!ward) throw notFound("Ward not found");
}

function normalizeDepartmentName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function departmentNamesWithinScope(
  names: readonly string[],
  allowedNames: readonly string[],
): boolean {
  if (!names.length) return false;
  const allowed = new Set(allowedNames.map(normalizeDepartmentName).filter(Boolean));
  return names.every((name) => {
    const normalized = normalizeDepartmentName(name);
    return normalized.length > 0 && allowed.has(normalized);
  });
}

export async function assertDepartmentNamesInScope(
  facilityId: string,
  departmentIds: readonly string[] | null,
  names: readonly string[],
): Promise<void> {
  if (departmentIds === null) return;
  const departments = await prisma.facilityDepartment.findMany({
    where: { facilityId, id: { in: [...departmentIds] }, active: true, archivedAt: null },
    select: { name: true },
  });
  if (!departmentNamesWithinScope(names, departments.map((department) => department.name))) {
    throw notFound("Department not found");
  }
}
