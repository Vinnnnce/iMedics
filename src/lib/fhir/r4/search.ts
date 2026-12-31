import type { FhirResource } from "./types";

export const DEFAULT_COUNT = 50;
export const MAX_COUNT = 100;

export class FhirSearchError extends Error {}

const DATE_ELEMENTS = ["effectiveDateTime", "authoredOn", "start", "recordedDate", "issued", "recorded"] as const;

export function primaryDate(resource: FhirResource): string | undefined {
  const period = resource.period as { start?: string } | undefined;
  return period?.start ?? DATE_ELEMENTS.map((key) => resource[key]).find((v): v is string => typeof v === "string");
}

type Coding = { system?: string; code?: string };
const codings = (value: unknown): Coding[] =>
  (Array.isArray(value) ? value : [value]).flatMap((concept) => (concept as { coding?: Coding[] } | undefined)?.coding ?? []);

/** FHIR token matching: "code", "system|code" or "system|". */
function tokenMatches(found: Coding[], token: string): boolean {
  const [system, code] = token.includes("|") ? token.split("|", 2) : [undefined, token];
  return found.some((c) => (system === undefined || c.system === system) && (!code || c.code === code));
}

/** Compares at the precision the client gave, so date=2026-05 means the whole month. */
function dateMatches(value: string | undefined, param: string): boolean {
  const match = /^(eq|ge|gt|le|lt)?(\d{4}(?:-\d{2}(?:-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2})?)?)?)?)$/.exec(param);
  if (!match) throw new FhirSearchError(`Invalid date: ${param}`);
  if (!value) return false;
  const [, prefix = "eq", wanted] = match;
  const actual = value.slice(0, wanted.length);
  if (prefix === "eq") return actual === wanted;
  if (prefix === "ge") return actual >= wanted;
  if (prefix === "gt") return actual > wanted;
  if (prefix === "le") return actual <= wanted;
  return actual < wanted;
}

const MATCHERS: Record<string, (resource: FhirResource, value: string) => boolean> = {
  _id: (r, v) => r.id === v,
  status: (r, v) => r.status === v,
  code: (r, v) => tokenMatches(codings(r.code ?? r.medicationCodeableConcept), v),
  category: (r, v) => tokenMatches(codings(r.category), v),
  date: (r, v) => dateMatches(primaryDate(r), v),
};
export const SEARCH_PARAMS = Object.keys(MATCHERS);

/** Comma means OR, a repeated parameter means AND. Unknown parameters are ignored and left out of the self link. */
export function filterResources(resources: FhirResource[], params: URLSearchParams): { matches: FhirResource[]; used: URLSearchParams } {
  const used = new URLSearchParams();
  let matches = resources;
  for (const [name, value] of params) {
    const matcher = MATCHERS[name];
    if (!matcher) continue;
    used.append(name, value);
    matches = matches.filter((resource) => value.split(",").some((part) => matcher(resource, part)));
  }
  return { matches, used };
}

function paging(params: URLSearchParams, name: string, fallback: number): number {
  const raw = params.get(name);
  if (raw === null) return fallback;
  if (!/^\d{1,6}$/.test(raw)) throw new FhirSearchError(`${name} must be a whole number`);
  return Number(raw);
}

export function searchBundle(resources: FhirResource[], params: URLSearchParams, url: string, base: string) {
  const { matches, used } = filterResources(resources, params);
  const count = Math.min(paging(params, "_count", DEFAULT_COUNT), MAX_COUNT);
  const offset = paging(params, "_offset", 0);
  const sorted = [...matches].sort((a, b) => (primaryDate(b) ?? "").localeCompare(primaryDate(a) ?? "") || a.id.localeCompare(b.id));
  const page = sorted.slice(offset, offset + count);

  const link = (at: number) => {
    const query = new URLSearchParams(used);
    query.set("_count", String(count));
    query.set("_offset", String(at));
    return `${url}?${query}`;
  };
  return {
    resourceType: "Bundle" as const,
    type: "searchset" as const,
    total: matches.length,
    link: [
      { relation: "self", url: link(offset) },
      ...(count > 0 && offset + count < matches.length ? [{ relation: "next", url: link(offset + count) }] : []),
    ],
    entry: page.map((resource) => ({ fullUrl: `${base}/${resource.resourceType}/${resource.id}`, resource, search: { mode: "match" as const } })),
  };
}
