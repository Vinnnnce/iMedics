import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Blueprint §3: platform roles ("Super Admin", "Support") have no routine access to clinical content;
 * emergency access is time-limited, reason-coded and audited (break-glass), never an ordinary route.
 * The access policy in lib/access.ts says the same: "ADMIN: no general access to patient records".
 *
 * A route that lists ADMIN among its roles and reads clinical models must put ADMIN through the same
 * patient scoping as everyone else (which refuses ADMIN). This guard exists because exactly that was
 * once missed: several routes listed ADMIN but only scoped patients and doctors, so an admin could read
 * or change any patient's cases and medication reminders.
 */
const API = path.join(process.cwd(), "src/app/api");

const CLINICAL = /prisma\.(patient|careCase|prescription|medicationReminder|doseEvent|consultation|clinicalDocument|patientDocument|medicalMedia|medicalHistory|labResult|labOrder|encounter|admission|investigation_\w+|aiAnalysis|conversation|chatMessage)\b/;
const SCOPED = /\b(findAccessiblePatient|findAccessibleDocument|patientScope|requireDoctorOrderAccess|requireHisAccess|requireFacilityAccess)\b/;

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? routes(full) : name === "route.ts" ? [full] : [];
  });
}

/** Role lists passed to withAuth([...]) in a route file. */
function roleLists(source: string): string[][] {
  return [...source.matchAll(/withAuth(?:<[^>]*>)?\(\s*\[([^\]]*)\]/g)].map((m) => [...m[1].matchAll(/"([A-Z_]+)"/g)].map((r) => r[1]));
}

describe("platform ADMIN has no unscoped access to clinical records", () => {
  const offenders = routes(API)
    .filter((file) => !file.includes(`${path.sep}api${path.sep}admin${path.sep}`))
    .filter((file) => {
      const source = readFileSync(file, "utf8");
      return roleLists(source).some((roles) => roles.includes("ADMIN")) && CLINICAL.test(source) && !SCOPED.test(source);
    })
    .map((file) => path.relative(API, file));

  it("every route that lists ADMIN and reads clinical models goes through patient scoping", () => {
    expect(offenders).toEqual([]);
  });

  it("the routes that used to leak no longer list ADMIN", () => {
    for (const route of ["cases/route.ts", "cases/[id]/route.ts", "cases/[id]/status/route.ts", "patient/reminders/route.ts", "patient/reminders/[id]/route.ts", "prescriptions/[id]/route.ts"]) {
      const lists = roleLists(readFileSync(path.join(API, route), "utf8"));
      expect(lists.length, route).toBeGreaterThan(0);
      for (const roles of lists) expect(roles, route).not.toContain("ADMIN");
    }
  });

  it("the guard itself recognises a leaking route", () => {
    const leaking = `export const GET = withAuth(["PATIENT", "ADMIN"], async () => { await prisma.careCase.findMany(); });`;
    expect(roleLists(leaking)[0]).toContain("ADMIN");
    expect(CLINICAL.test(leaking) && !SCOPED.test(leaking)).toBe(true);
  });
});
