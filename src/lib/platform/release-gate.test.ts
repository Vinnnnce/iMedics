import { existsSync, mkdtempSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";

/**
 * The release script gates the *migration*, not the build: a push must always
 * produce a compiled application, while a healthcare migration may only run
 * with an operator's release approval, a restore-verified backup and a backup
 * reference. `npm` and `npx` are shimmed so the test exercises the gate in
 * milliseconds instead of recompiling Next.js, and the shim records every
 * command the script would have run.
 */
function sandbox() {
  const dir = mkdtempSync(path.join(tmpdir(), "release-gate-"));
  const log = path.join(dir, "calls.log");
  writeFileSync(log, "");
  const shim = path.join(dir, "shim.sh");
  writeFileSync(shim, `#!/usr/bin/env bash\necho "$(basename "$0") $*" >> "${log}"\nexit 0\n`);
  chmodSync(shim, 0o755);
  for (const name of ["npm", "npx"]) writeFileSync(path.join(dir, name), readFileSync(shim));
  for (const name of ["npm", "npx"]) chmodSync(path.join(dir, name), 0o755);
  const bashCandidates = [
    process.env.COMSPEC ? path.join(path.dirname(process.env.COMSPEC), "Git", "bin", "bash.exe") : "",
    "C:\\Program Files\\Git\\bin\\bash.exe",
    "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
  ].filter(Boolean);
  const bash = ["bash", ...bashCandidates].find((candidate) =>
    candidate === "bash" ? !process.platform?.startsWith("win") : existsSync(candidate),
  ) ?? "bash";
  const run = (env: Record<string, string>) => {
    writeFileSync(log, "");
    const r = spawnSync(bash, ["scripts/release-safe-build.sh"], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, MEDIC1905_ORG_RELEASE_APPROVED: "", MEDIC1905_ORG_BACKUP_RESTORE_VERIFIED: "", MEDIC1905_ORG_BACKUP_REFERENCE: "", MEDIC1905_REQUIRE_MIGRATION: "", ...env },
    });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls: readFileSync(log, "utf8") };
  };
  return run;
}

describe("production release approval boundary", () => {
  it("always builds, and never migrates, without complete approval", () => {
    const run = sandbox();
    for (const [approved, restored, reference] of [["", "", ""], ["1", "", "change-reference"], ["1", "1", ""], ["", "1", "change-reference"]]) {
      const r = run({ MEDIC1905_ORG_RELEASE_APPROVED: approved, MEDIC1905_ORG_BACKUP_RESTORE_VERIFIED: restored, MEDIC1905_ORG_BACKUP_REFERENCE: reference });
      expect(r.status, `${approved},${restored},${reference}`).toBe(0);
      expect(r.calls).toContain("next build");
      expect(r.calls).not.toContain("migrate");
      expect(r.calls).not.toContain("prisma:migrate:deploy");
      expect(r.stderr).toContain("migration was NOT applied");
    }
  }, 120_000);

  it("halts a release that demands a migration when approval is missing", () => {
    const r = sandbox()({ MEDIC1905_REQUIRE_MIGRATION: "1" });
    expect(r.status).toBe(78);
    expect(r.calls).toContain("next build");
    expect(r.calls).not.toContain("prisma:migrate:deploy");
    expect(r.stderr).toContain("migration was NOT applied");
  }, 30_000);

  it("applies the migration only with approval, a restore-verified backup and a reference", () => {
    const r = sandbox()({ MEDIC1905_ORG_RELEASE_APPROVED: "1", MEDIC1905_ORG_BACKUP_RESTORE_VERIFIED: "1", MEDIC1905_ORG_BACKUP_REFERENCE: "backup-2026-12-03", MEDIC1905_REQUIRE_MIGRATION: "1" });
    expect(r.status).toBe(0);
    expect(r.calls).toContain("prisma:migrate:deploy");
    expect(r.stderr).not.toContain("migration was NOT applied");
  }, 30_000);
});
