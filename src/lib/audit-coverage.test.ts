import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Blueprint §11 and §18: "trace every sensitive read/write, export, signature, release ... to actor,
 * patient, organisation and time". A route that returns ONE identifiable clinical record (a GET on a
 * `[id]` path that reads clinical models) must write an audit event, or be listed below with the reason
 * it is covered another way. Lists, catalogues and aggregates are intentionally out of scope.
 */
const API = path.join(process.cwd(), "src/app/api");

const CLINICAL = /prisma\.(patient|careCase|prescription|consultation|clinicalDocument|patientDocument|medicalMedia|medicalHistory|labResult|encounter|admission|investigation_(orders|order_items|results|media)|medicationOrder|facilityInvoice)\b/;
const AUDIT = /\b(writeAudit|auditHis|auditInvestigation|auditDocumentAccess|auditAnalytics|documentEvent|auditLog\.create)\b/;

/** Routes that are covered by a different, equally attributable mechanism. */
const COVERED_ELSEWHERE: Record<string, string> = {
  "patient/clinical-documents/[id]/pdf": "records a PATIENT_DOWNLOADED event in the clinical document event ledger (documentEvent)",
  "doctors/[id]/pricing": "returns a doctor's fee for the caller; it only reads the caller's own patient id and returns no clinical record",
};

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? routes(full) : name === "route.ts" ? [full] : [];
  });
}

describe("audit coverage of single-record clinical reads", () => {
  const candidates = routes(API)
    .map((file) => ({ file, rel: path.relative(API, file).replace(/\\/g, "/").replace(/\/route\.ts$/, "") }))
    .filter(({ rel }) => rel.includes("[") && !rel.startsWith("admin/"))
    .filter(({ file }) => {
      const source = readFileSync(file, "utf8");
      return /export const GET\s*=/.test(source) && CLINICAL.test(source);
    });

  it("finds the routes this guard is about", () => {
    expect(candidates.length).toBeGreaterThanOrEqual(15);
  });

  it("every one writes an audit event or is covered elsewhere", () => {
    const missing = candidates
      .filter(({ file, rel }) => !AUDIT.test(readFileSync(file, "utf8")) && !(rel in COVERED_ELSEWHERE))
      .map(({ rel }) => rel);
    expect(missing).toEqual([]);
  });

  it("the exemptions are real routes, so the list cannot rot", () => {
    const known = new Set(candidates.map((c) => c.rel));
    for (const rel of Object.keys(COVERED_ELSEWHERE)) expect(known.has(rel), rel).toBe(true);
  });
});
