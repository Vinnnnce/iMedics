import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkAuthorizeRequest } from "./authorize";
import { corsHeaders, fhirBaseUrl, smartClients } from "./config";
import { grantedScopes, requestedTypes } from "./scopes";

const client = { id: "demo", name: "Demo", redirectUris: ["https://app.example/cb"] };
const request = () => ({
  response_type: "code", client_id: "demo", redirect_uri: "https://app.example/cb", scope: "launch/patient patient/*.rs",
  state: "s1", aud: fhirBaseUrl(), code_challenge: "a".repeat(43), code_challenge_method: "S256",
});

beforeEach(() => vi.stubEnv("FHIR_CLIENTS", JSON.stringify([client])));
afterEach(() => vi.unstubAllEnvs());

describe("authorization request", () => {
  it("accepts a complete request", () => {
    expect(checkAuthorizeRequest(request()).kind).toBe("ok");
  });

  it("never redirects to an unknown app or address", () => {
    expect(checkAuthorizeRequest({ ...request(), client_id: "other" }).kind).toBe("reject");
    expect(checkAuthorizeRequest({ ...request(), redirect_uri: "https://app.example/cb/evil" }).kind).toBe("reject");
  });

  it.each([
    ["code_challenge_method", "plain", "invalid_request"],
    ["aud", "https://elsewhere.example", "invalid_request"],
    ["scope", "patient/*.write", "invalid_scope"],
    ["response_type", "token", "unsupported_response_type"],
  ])("redirects with an error for a bad %s", (key, value, error) => {
    const check = checkAuthorizeRequest({ ...request(), [key]: value });
    expect(check.kind === "redirect" && new URL(check.url).searchParams.get("error")).toBe(error);
  });
});

describe("configuration", () => {
  it("allows no app when the list is malformed or insecure", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("FHIR_CLIENTS", "nope");
    expect(smartClients()).toEqual([]);
    vi.stubEnv("FHIR_CLIENTS", JSON.stringify([{ ...client, redirectUris: ["http://app.example/cb"] }]));
    expect(smartClients()).toEqual([]);
  });

  it("allows browser calls only from registered origins", () => {
    const from = (origin: string) => corsHeaders(new Request("https://x", { headers: { origin } }));
    expect(from("https://app.example")["Access-Control-Allow-Origin"]).toBe("https://app.example");
    expect(from("https://evil.example")).toEqual({});
  });
});

describe("scopes", () => {
  it("never grants more than was asked or ticked", () => {
    expect(requestedTypes("patient/*.write user/*.read")).toEqual([]);
    expect(grantedScopes("patient/Observation.read", ["results", "medicines"])).toEqual(["patient/Observation.rs"]);
    expect(grantedScopes("patient/*.rs", [])).toEqual([]);
  });
});
