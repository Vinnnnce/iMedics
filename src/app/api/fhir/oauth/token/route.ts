import type { NextRequest } from "next/server";
import { RateLimitError } from "@/lib/errors";
import { clientFingerprint, enforceRateLimit } from "@/lib/rate-limit";
import { corsHeaders, fhirApiEnabled, findClient } from "@/lib/fhir/smart/config";
import { clientSecretMatches, exchangeCode, TOKEN_TTL_SECONDS } from "@/lib/fhir/smart/grants";

const RATE = { scope: "fhir-token", limit: 20, windowSeconds: 60 };

/** RFC 6749 client credentials, from the Basic header or the form. */
function credentials(req: NextRequest, form: URLSearchParams) {
  const basic = /^Basic (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (basic) {
    const [id, secret] = Buffer.from(basic, "base64").toString().split(":", 2);
    return { id, secret };
  }
  return { id: form.get("client_id") ?? "", secret: form.get("client_secret") ?? undefined };
}

export async function POST(req: NextRequest) {
  const headers = { ...corsHeaders(req), "Cache-Control": "no-store", Pragma: "no-cache" };
  const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
  if (!fhirApiEnabled()) return fail("invalid_request", 404);

  try {
    await enforceRateLimit(RATE, `ip-${clientFingerprint(req)}`);
  } catch (error) {
    if (error instanceof RateLimitError) return fail("slow_down", 429);
    throw error;
  }

  const form = new URLSearchParams(await req.text());
  if (form.get("grant_type") !== "authorization_code") return fail("unsupported_grant_type");
  const { id, secret } = credentials(req, form);
  const client = findClient(id);
  if (!client || !clientSecretMatches(client, secret)) return fail("invalid_client", 401);

  const [code, redirectUri, verifier] = ["code", "redirect_uri", "code_verifier"].map((key) => form.get(key));
  if (!code || !redirectUri || !verifier) return fail("invalid_request");

  const issued = await exchangeCode({ client, code, redirectUri, verifier });
  if (!issued) return fail("invalid_grant");

  return Response.json(
    { access_token: issued.token, token_type: "Bearer", expires_in: TOKEN_TTL_SECONDS, scope: issued.scopes.join(" "), patient: issued.patientId },
    { headers },
  );
}

export function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}
