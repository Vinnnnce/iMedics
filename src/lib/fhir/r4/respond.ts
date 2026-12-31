const FHIR_JSON = "application/fhir+json; charset=utf-8";

export function fhirResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": FHIR_JSON, "Cache-Control": "private, no-store", ...headers } });
}

export function operationOutcome(status: number, code: string, diagnostics: string, headers: Record<string, string> = {}) {
  return fhirResponse({ resourceType: "OperationOutcome", issue: [{ severity: "error", code, diagnostics }] }, status, headers);
}
