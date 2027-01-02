import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The ADMIN account role only proves someone works for Medic1905. What they may open is decided by
 * their team role, so every admin handler and page must name the permission it needs. A new one
 * without a check fails here instead of silently opening to all staff.
 */
const APP = path.join(process.cwd(), "src/app");

function files(dir: string, name: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? files(full, name) : entry === name ? [full] : [];
  });
}
const label = (file: string) => path.relative(APP, file);

const handlers = files(path.join(APP, "api/admin"), "route.ts").flatMap((file) =>
  readFileSync(file, "utf8")
    .split(/(?=^export const (?:GET|POST|PUT|PATCH|DELETE)\b)/m)
    .slice(1)
    .map((source) => ({ name: `${source.match(/GET|POST|PUT|PATCH|DELETE/)![0]} ${label(file)}`, source })));

const pages = [...files(path.join(APP, "admin"), "page.tsx"), ...files(path.join(APP, "super-admin"), "page.tsx")]
  .map((file) => ({ name: label(file), source: readFileSync(file, "utf8") }));

/** Pages with no section of their own, and why that is safe. */
const REVIEWED_PAGES: Record<string, string> = {
  "admin/page.tsx": "every staff member's home: shows only the cards their permissions allow",
  "admin/dashboard/page.tsx": "redirects to /admin",
};

describe("admin permission inventory", () => {
  it("finds the admin handlers and pages", () => {
    expect(handlers.length).toBeGreaterThan(70);
    expect(pages.length).toBeGreaterThan(40);
  });

  it("every admin API handler checks a team permission or the Super Admin grant", () => {
    const open = handlers.filter((h) => !/await (requireAdminPermission|requireSuperAdmin)\(/.test(h.source)).map((h) => h.name);
    expect(open).toEqual([]);
  });

  it("every admin page checks a section or the Super Admin grant", () => {
    const open = pages
      .filter((p) => !(p.name in REVIEWED_PAGES) && !/await (requireSectionPage|requireSuperAdminPage)\(/.test(p.source))
      .map((p) => p.name);
    expect(open).toEqual([]);
  });
});
