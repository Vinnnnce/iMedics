import { smartConfiguration } from "../smart/config";
import { SEARCH_PARAMS } from "./search";
import { RESOURCE_TYPES } from "./store";

const PARAM_TYPE: Record<string, string> = { _id: "token", status: "token", code: "token", category: "token", date: "date" };

export function capabilityStatement(base: string) {
  const smart = smartConfiguration();
  return {
    resourceType: "CapabilityStatement",
    status: "active",
    date: "2026-12-31",
    kind: "instance",
    software: { name: "Medic1905" },
    implementation: { description: "Medic1905 patient access API (read only)", url: base },
    fhirVersion: "4.0.1",
    format: ["application/fhir+json"],
    rest: [{
      mode: "server",
      security: {
        cors: true,
        service: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/restful-security-service", code: "SMART-on-FHIR" }] }],
        extension: [{
          url: "http://fhir-registry.smarthealthit.org/StructureDefinition/oauth-uris",
          extension: [{ url: "authorize", valueUri: smart.authorization_endpoint }, { url: "token", valueUri: smart.token_endpoint }],
        }],
      },
      resource: RESOURCE_TYPES.map((type) => ({
        type,
        interaction: [{ code: "read" }, { code: "search-type" }],
        searchParam: SEARCH_PARAMS.map((name) => ({ name, type: PARAM_TYPE[name] })),
        ...(type === "Patient" ? { operation: [{ name: "everything", definition: "http://hl7.org/fhir/OperationDefinition/Patient-everything" }] } : {}),
      })),
    }],
  };
}
