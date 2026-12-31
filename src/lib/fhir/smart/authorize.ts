import { z } from "zod";
import { fhirBaseUrl, findClient, type SmartClient } from "./config";
import { requestedTypes } from "./scopes";

export const authorizeParams = z.object({
  response_type: z.string().optional(),
  client_id: z.string().optional(),
  redirect_uri: z.string().optional(),
  scope: z.string().max(2000).optional(),
  state: z.string().max(512).optional(),
  aud: z.string().optional(),
  code_challenge: z.string().optional(),
  code_challenge_method: z.string().optional(),
});
export type AuthorizeParams = z.infer<typeof authorizeParams>;

export type AuthorizeCheck =
  /** The app or return address cannot be trusted, so the person is told here and never redirected. */
  | { kind: "reject"; message: string }
  | { kind: "redirect"; url: string }
  | { kind: "ok"; client: SmartClient; redirectUri: string; scope: string; state: string; codeChallenge: string };

export function redirectWith(redirectUri: string, params: Record<string, string>): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

export function checkAuthorizeRequest(params: AuthorizeParams): AuthorizeCheck {
  const client = params.client_id ? findClient(params.client_id) : undefined;
  if (!client) return { kind: "reject", message: "This app is not registered with Medic1905." };
  const redirectUri = params.redirect_uri;
  if (!redirectUri || !client.redirectUris.includes(redirectUri)) return { kind: "reject", message: "The app asked to send you to an address it has not registered." };

  const state = params.state ?? "";
  const fail = (error: string, description: string): AuthorizeCheck => ({
    kind: "redirect",
    url: redirectWith(redirectUri, { error, error_description: description, ...(state ? { state } : {}) }),
  });
  if (params.response_type !== "code") return fail("unsupported_response_type", "Only the authorization code flow is supported");
  if (!state) return fail("invalid_request", "state is required");
  if (params.aud?.replace(/\/$/, "") !== fhirBaseUrl()) return fail("invalid_request", "aud must be this FHIR server");
  if (params.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(params.code_challenge ?? "")) {
    return fail("invalid_request", "PKCE with S256 is required");
  }
  if (requestedTypes(params.scope ?? "").length === 0) return fail("invalid_scope", "No supported read scope was requested");
  return { kind: "ok", client, redirectUri, scope: params.scope!, state, codeChallenge: params.code_challenge! };
}
