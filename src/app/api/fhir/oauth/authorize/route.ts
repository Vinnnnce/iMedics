import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";
import { authorizeParams, checkAuthorizeRequest, redirectWith } from "@/lib/fhir/smart/authorize";
import { fhirApiEnabled } from "@/lib/fhir/smart/config";
import { createAuthorizationCode } from "@/lib/fhir/smart/grants";
import { ACCESS_GROUPS, grantedScopes, type AccessGroupKey } from "@/lib/fhir/smart/scopes";
import { prisma } from "@/lib/prisma";

const keys = ACCESS_GROUPS.map((group) => group.key) as [AccessGroupKey, ...AccessGroupKey[]];
const schema = z.object({ request: authorizeParams, allow: z.boolean(), groups: z.array(z.enum(keys)).max(keys.length) });

// POST /api/fhir/oauth/authorize — the patient's own answer on the consent screen.
export const POST = withAuth(["PATIENT"], async (req, { user }) => {
  if (!fhirApiEnabled()) throw notFound("Not found");
  const body = await parseBody(req, schema);
  const check = checkAuthorizeRequest(body.request);
  if (check.kind === "reject") throw badRequest(check.message);
  if (check.kind === "redirect") return NextResponse.json({ redirectUrl: check.url });

  const scopes = body.allow ? grantedScopes(check.scope, body.groups) : [];
  if (scopes.length === 0) {
    return NextResponse.json({ redirectUrl: redirectWith(check.redirectUri, { error: "access_denied", state: check.state }) });
  }

  const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (!patient) throw notFound("Patient profile not found");
  const { code, grantId } = await createAuthorizationCode({
    patientId: patient.id, client: check.client, scopes, redirectUri: check.redirectUri, codeChallenge: check.codeChallenge,
  });
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: patient.id, action: "FHIR_ACCESS_APPROVED", resourceType: "FhirGrant", resourceId: grantId, details: { clientId: check.client.id, scopes }, req });
  return NextResponse.json({ redirectUrl: redirectWith(check.redirectUri, { code, state: check.state }) });
}, { rateLimit: { scope: "fhir-authorize", limit: 20, windowSeconds: 10 * 60 } });
