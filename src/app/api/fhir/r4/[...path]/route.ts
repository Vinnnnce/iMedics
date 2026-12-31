import type { NextRequest } from "next/server";
import { handleFhirRead } from "@/lib/fhir/r4/handler";
import { corsHeaders } from "@/lib/fhir/smart/config";

// Read-only FHIR R4. The bearer token is the credential; see docs/FHIR_API.md.
export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return handleFhirRead(req, (await params).path);
}

export function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}
