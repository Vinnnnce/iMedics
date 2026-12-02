import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { writeAudit } from "@/lib/audit";
import { bearerFor, parseQidoStudies, qidoStudyQuery, urlProblem } from "@/lib/imaging/dicomweb";

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  qidoBaseUrl: z.string().trim().url().max(500),
  wadoBaseUrl: z.string().trim().url().max(500),
  stowBaseUrl: z.string().trim().url().max(500).nullish(),
  authSecretRef: z.string().trim().regex(/^[A-Z][A-Z0-9_]{2,60}$/, "Use an UPPER_SNAKE_CASE environment variable name").nullish(),
});

// GET /api/facility/imaging/pacs-endpoints?endpointId=&patientId= — list configured endpoints, or (with endpointId) run a QIDO-RS study search.
const getSchema = z.object({ endpointId: z.string().uuid().optional(), patientId: z.string().trim().max(64).optional(), accession: z.string().trim().max(64).optional(), modality: z.string().trim().max(16).optional() });
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "VIEW_PATIENT_DOCUMENTS", req);
  const q = parseQuery(req, getSchema);
  if (!q.endpointId) {
    const endpoints = await prisma.pacsEndpoint.findMany({ where: { facilityId: access.facility.id }, select: { id: true, name: true, qidoBaseUrl: true, wadoBaseUrl: true, stowBaseUrl: true, active: true }, orderBy: { name: "asc" } });
    return NextResponse.json({ endpoints });
  }
  const endpoint = await prisma.pacsEndpoint.findFirst({ where: { id: q.endpointId, facilityId: access.facility.id, active: true } });
  if (!endpoint) throw notFound("PACS endpoint not found");
  if (!q.patientId && !q.accession) throw badRequest("Provide a patientId or accession to search");
  const target = qidoStudyQuery(endpoint.qidoBaseUrl, q);
  const problem = urlProblem(target);
  if (problem) throw badRequest(problem);
  let res: Response;
  try { res = await fetch(target, { headers: { Accept: "application/dicom+json", ...bearerFor(endpoint.authSecretRef) }, redirect: "manual", signal: AbortSignal.timeout(10_000) }); }
  catch { throw badRequest("The PACS did not respond"); }
  if (res.status === 204) return NextResponse.json({ studies: [], source: "DICOMWEB" });
  if (!res.ok) throw badRequest(`The PACS returned ${res.status}`);
  await writeAudit({ userId: user.id, actorRole: user.role, action: "PACS_SEARCH", resourceType: "PacsEndpoint", resourceId: endpoint.id, facilityId: access.facility.id, details: { hasPatientId: Boolean(q.patientId) }, req });
  return NextResponse.json({ studies: parseQidoStudies(await res.json()), source: "DICOMWEB" });
});

// POST — register a DICOMweb endpoint. Credentials are never stored here, only the NAME of the environment variable that holds them.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_HOSPITAL_SETTINGS", req);
  const body = await parseBody(req, createSchema);
  for (const url of [body.qidoBaseUrl, body.wadoBaseUrl, body.stowBaseUrl]) {
    const problem = url ? urlProblem(url) : null;
    if (problem) throw badRequest(problem);
  }
  const endpoint = await prisma.pacsEndpoint.create({ data: { facilityId: access.facility.id, name: body.name, qidoBaseUrl: body.qidoBaseUrl, wadoBaseUrl: body.wadoBaseUrl, stowBaseUrl: body.stowBaseUrl ?? null, authSecretRef: body.authSecretRef ?? null } });
  await writeAudit({ userId: user.id, actorRole: user.role, action: "PACS_ENDPOINT_CREATED", resourceType: "PacsEndpoint", resourceId: endpoint.id, facilityId: access.facility.id, req });
  return NextResponse.json({ endpoint: { id: endpoint.id, name: endpoint.name } }, { status: 201 });
});
