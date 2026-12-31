import { describe, expect, it } from "vitest";
import { FhirSearchError, filterResources, searchBundle } from "./search";

const observation = (id: string, date: string, code = "718-7") => ({
  resourceType: "Observation", id, status: "final", effectiveDateTime: date,
  code: { coding: [{ system: "http://loinc.org", code }] },
});
const all = [observation("a", "2026-04-30T10:00:00.000Z"), observation("b", "2026-05-02T10:00:00.000Z", "2345-7")];
const ids = (query: string) => filterResources(all, new URLSearchParams(query)).matches.map((r) => r.id);

describe("FHIR search", () => {
  it("matches tokens with and without a system", () => {
    expect(ids("code=718-7")).toEqual(["a"]);
    expect(ids("code=http://loinc.org|2345-7")).toEqual(["b"]);
    expect(ids("code=urn:other|2345-7")).toEqual([]);
    expect(ids("code=718-7,2345-7")).toEqual(["a", "b"]);
  });

  it("compares dates at the precision given and combines repeats with AND", () => {
    expect(ids("date=2026-05")).toEqual(["b"]);
    expect(ids("date=le2026-04-30")).toEqual(["a"]);
    expect(ids("date=ge2026-04-01&date=lt2026-05-01")).toEqual(["a"]);
    expect(() => ids("date=yesterday")).toThrow(FhirSearchError);
  });

  it("pages newest first and keeps unknown parameters out of the links", () => {
    const bundle = searchBundle(all, new URLSearchParams("_count=1&bogus=1"), "https://x/fhir/Observation", "https://x/fhir");
    expect(bundle.total).toBe(2);
    expect(bundle.entry[0].resource.id).toBe("b");
    expect(bundle.link.map((l) => l.relation)).toEqual(["self", "next"]);
    expect(bundle.link[1].url).toBe("https://x/fhir/Observation?_count=1&_offset=1");
  });

  it("rejects a bad page size", () => {
    expect(() => searchBundle(all, new URLSearchParams("_count=-1"), "u", "b")).toThrow(FhirSearchError);
  });
});
