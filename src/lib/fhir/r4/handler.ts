import type { NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { RateLimitError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { runWithRlsContext } from "@/lib/rls-context";
import { safeErrorMetadata } from "@/lib/safe-error";
import { corsHeaders, fhirApiEnabled, fhirBaseUrl, smartConfiguration } from "../smart/config";
import { findTokenGrant } from "../smart/grants";
import { requestedTypes } from "../smart/scopes";
import { capabilityStatement } from "./capability";
import { fhirResponse, operationOutcome } from "./respond";
import { FhirSearchError, searchBundle } from "./search";
import { isResourceType, loadResources } from "./store";

const RATE = { scope: "fhir-read", limit: 120, windowSeconds: 60 };

async function route(req: NextRequest, path: string[], cors: Record<string, string>): Promise<Response> {
  const base = fhirBaseUrl();
  const [first, second, third] = path;

  // Discovery is public; it describes the server and holds no patient data.
  if (path.length === 1 && first === "metadata") return fhirResponse(capabilityStatement(base), 200, cors);
  if (path.join("/") === ".well-known/smart-configuration") {
    return Response.json(smartConfiguration(), { headers: cors });
  }

  const token = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const grant = token ? await findTokenGrant(token) : null;
  if (!grant) return operationOutcome(401, "login", "A valid access token is required", { ...cors, "WWW-Authenticate": "Bearer" });
  await enforceRateLimit(RATE, grant.id);

  const allowed = requestedTypes(grant.scopes.join(" "));
  const everything = first === "Patient" && third === "$everything" && path.length === 3;
  if (!everything && (path.length > 2 || !first || !isResourceType(first))) return operationOutcome(404, "not-found", "Unknown resource", cors);
  if (!everything && !allowed.includes(first as (typeof allowed)[number])) return operationOutcome(403, "forbidden", `Access to ${first} was not granted`, cors);

  const params = req.nextUrl.searchParams;
  const askedPatient = params.get("patient")?.replace(/^Patient\//, "");
  if ((askedPatient && askedPatient !== grant.patientId) || (everything && second !== grant.patientId)) {
    return operationOutcome(403, "forbidden", "This token only covers the patient who approved it", cors);
  }

  const audit = (resource: string) => writeAudit({
    patientId: grant.patientId, action: "FHIR_RECORD_READ", resourceType: resource,
    details: { clientId: grant.clientId, grantId: grant.id, ...(second && !everything ? { fhirId: second } : {}) }, req,
  });

  if (everything) {
    const resources = await loadResources(grant.patientId, allowed);
    await audit("Patient/$everything");
    return fhirResponse(searchBundle(resources, params, `${base}/Patient/${second}/$everything`, base), 200, cors);
  }

  const resources = await loadResources(grant.patientId, [first as (typeof allowed)[number]]);
  await audit(first);
  if (second) {
    const resource = resources.find((r) => r.id === second);
    return resource ? fhirResponse(resource, 200, cors) : operationOutcome(404, "not-found", "No such resource", cors);
  }
  return fhirResponse(searchBundle(resources, params, `${base}/${first}`, base), 200, cors);
}

export async function handleFhirRead(req: NextRequest, path: string[]): Promise<Response> {
  if (!fhirApiEnabled()) return operationOutcome(404, "not-found", "Not found");
  const cors = corsHeaders(req);
  try {
    return await runWithRlsContext(() => route(req, path, cors));
  } catch (error) {
    if (error instanceof FhirSearchError) return operationOutcome(400, "invalid", error.message, cors);
    if (error instanceof RateLimitError) return operationOutcome(429, "throttled", "Too many requests", cors);
    console.error("FHIR request failed", safeErrorMetadata(error));
    return operationOutcome(500, "exception", "The request could not be completed", cors);
  }
}
