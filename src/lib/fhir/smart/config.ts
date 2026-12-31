import { z } from "zod";
import { siteUrl } from "@/lib/site-url";

/** The whole FHIR API is off unless switched on. */
export const fhirApiEnabled = () => process.env.NEXT_PUBLIC_FEATURE_FHIR_API === "true";

const clientSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(160),
  redirectUris: z.array(z.url().refine((uri) => {
    const url = new URL(uri);
    return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost");
  }, "Redirect URIs must use https")).min(1),
  /** SHA-256 (hex) of the secret, for server apps. Omit for browser and mobile apps, which rely on PKCE. */
  secretSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
export type SmartClient = z.infer<typeof clientSchema>;

/** Apps the operator has reviewed and allowed. A malformed list allows none. */
export function smartClients(): SmartClient[] {
  const raw = process.env.FHIR_CLIENTS?.trim();
  if (!raw) return [];
  try {
    return z.array(clientSchema).parse(JSON.parse(raw));
  } catch {
    console.error("FHIR_CLIENTS is not a valid client list; no external app can connect");
    return [];
  }
}

export const findClient = (id: string) => smartClients().find((client) => client.id === id);

const origin = () => String(siteUrl()).replace(/\/$/, "");
export const fhirBaseUrl = () => `${origin()}/api/fhir/r4`;

export function smartConfiguration() {
  return {
    authorization_endpoint: `${origin()}/oauth/fhir/authorize`,
    token_endpoint: `${origin()}/api/fhir/oauth/token`,
    grant_types_supported: ["authorization_code"],
    response_types_supported: ["code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
    scopes_supported: ["launch/patient", "patient/*.rs", "patient/*.read"],
    capabilities: ["launch-standalone", "client-public", "client-confidential-symmetric", "context-standalone-patient", "permission-patient", "permission-v1", "permission-v2"],
  };
}

/** Browser apps may call the API only from the origin of a registered redirect URI. */
export function corsHeaders(request: Request): Record<string, string> {
  const requestOrigin = request.headers.get("origin");
  const allowed = requestOrigin && smartClients().some((c) => c.redirectUris.some((uri) => new URL(uri).origin === requestOrigin));
  return allowed
    ? { "Access-Control-Allow-Origin": requestOrigin, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", Vary: "Origin" }
    : {};
}
