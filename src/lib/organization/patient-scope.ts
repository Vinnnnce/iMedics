import { prisma } from "@/lib/prisma";
import { notFound } from "@/lib/errors";
import { moduleForPath } from "@/lib/platform/policy";
import { assertStaffCanReachPatient, type StaffMembershipInfo } from "@/lib/staff-access";
import { admissionDepartmentFilter, wardsInDepartmentScope } from "./department-scope";
const protectedModules = new Set(["PATIENTS", "CLINICAL_DOCUMENTS", "CONSULTATIONS", "PRESCRIPTIONS", "LABORATORY", "DIAGNOSTICS", "NURSING", "ADMISSIONS", "EMERGENCY"]);
const departmentScopedWorklists = new Set([
  "/api/facility/admissions",
  "/api/facility/his/beds",
  "/api/facility/his/bed-board",
  "/api/facility/his/wards",
  "/api/facility/his/nursing/board",
  "/api/facility/his/nursing/shifts",
  "/api/facility/his/nursing/staffing-policy",
  "/api/facility/his/nursing/tasks",
]);
/**
 * Common patient boundary for facility APIs. Limited/department users cannot
 * fall back to unfiltered collections or unknown patient-resource identifiers.
 * Detailed handlers still enforce their tenant, workflow and professional checks.
 */
export async function assertRequestPatientScope(membership: StaffMembershipInfo, req: Request) {
  const url = new URL(req.url), path = url.pathname;
  const featureModule = moduleForPath(path);
  if (!featureModule || !protectedModules.has(featureModule)) return;
  if (
    membership.accessLevel === "DEPARTMENT"
    && membership.departmentIds.length > 0
    && path === "/api/facility/his/nursing/assignments"
    && req.method === "POST"
  ) {
    const body = await req.clone().json().catch(() => null);
    const admissionId = typeof body?.admissionId === "string" ? body.admissionId : "";
    if (!/^[0-9a-f-]{36}$/i.test(admissionId)) throw notFound("Admission not found");
    const wards = await wardsInDepartmentScope(membership.facilityId, membership.departmentIds);
    const admission = await prisma.admission.findFirst({
      where: {
        id: admissionId,
        facilityId: membership.facilityId,
        status: "ACTIVE",
        ...admissionDepartmentFilter(wards),
      },
      select: { patientId: true },
    });
    if (!admission) throw notFound("Admission not found");
    await assertStaffCanReachPatient(membership, admission.patientId);
    return;
  }
  const limited = ["LIMITED", "DEPARTMENT"].includes(membership.accessLevel);
  const departmentWorklist = membership.accessLevel === "DEPARTMENT"
    && membership.departmentIds.length > 0
    && req.method === "GET"
    && departmentScopedWorklists.has(path);
  const departmentScopedResource = membership.accessLevel === "DEPARTMENT"
    && membership.departmentIds.length > 0
    && (
      (/^\/api\/facility\/his\/wards\/[0-9a-f-]{36}$/i.test(path) && ["PATCH", "DELETE", "POST"].includes(req.method))
      || (/^\/api\/facility\/his\/beds\/[0-9a-f-]{36}$/i.test(path) && req.method === "PATCH")
      || (/^\/api\/facility\/his\/beds\/[0-9a-f-]{36}\/history$/i.test(path) && req.method === "GET")
      || (/^\/api\/facility\/his\/nursing\/tasks\/[0-9a-f-]{36}$/i.test(path) && req.method === "PATCH")
      || (/^\/api\/facility\/his\/nursing\/shifts\/[0-9a-f-]{36}$/i.test(path) && req.method === "PATCH")
      || (/^\/api\/facility\/his\/nursing\/assignments\/[0-9a-f-]{36}$/i.test(path) && req.method === "DELETE")
    );
  const resource = path.match(/\/([^/]+)\/([0-9a-f-]{36})(?:\/|$)/i);
  let patientId: string | null = null;
  if (resource) {
    const [ , type, id ] = resource;
    const where = { id, facilityId: membership.facilityId };
    if (type === "documents" && path.includes("/his/")) patientId = (await prisma.clinicalDocument.findFirst({ where, select: { patientId: true } }))?.patientId ?? null;
    else if (type === "encounters") patientId = (await prisma.encounter.findFirst({ where, select: { patientId: true } }))?.patientId ?? null;
    else if (type === "admissions") patientId = (await prisma.admission.findFirst({ where, select: { patientId: true } }))?.patientId ?? null;
    else if (type === "medication-orders") patientId = (await prisma.medicationOrder.findFirst({ where, select: { patientId: true } }))?.patientId ?? null;
    else if (type === "media") patientId = (await prisma.medicalMedia.findFirst({ where, select: { patientId: true } }))?.patientId ?? null;
    else if (type === "lab-orders") patientId = (await prisma.labOrder.findFirst({ where: { id, OR: [{ performingFacilityId: membership.facilityId }, { requestingFacilityId: membership.facilityId }] }, select: { patientId: true } }))?.patientId ?? null;
    else if (type === "patients") patientId = id;
    // Never let a supplied patientId override a different path resource.
    if (!patientId && limited && !departmentScopedResource) throw notFound("Patient-scoped access is required for this resource");
  } else {
    patientId = url.searchParams.get("patientId");
    if (!patientId && !["GET", "HEAD"].includes(req.method) && req.headers.get("content-type")?.includes("application/json")) {
      const body = await req.clone().json().catch(() => null);
      if (typeof body?.patientId === "string") patientId = body.patientId;
    }
  }
  if (patientId) {
    if (!/^[0-9a-f-]{36}$/i.test(patientId)) throw notFound("Patient not found");
    await assertStaffCanReachPatient(membership, patientId);
  } else if (limited && !departmentWorklist && !departmentScopedResource) throw notFound("Select an assigned patient before accessing clinical records");
}
