import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DIAGNOSTIC_CENTRE_NAVIGATION, FACILITY_NAVIGATION, HOSPITAL_NAVIGATION,
  LABORATORY_NAVIGATION, PHARMACY_NAVIGATION, facilityNavigation,
} from "./facility-navigation";

const kinds = ["HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"] as const;

describe("facility workspaces", () => {
  it("starts every workspace at its own command page", () => {
    expect(FACILITY_NAVIGATION.HOSPITAL[0].href).toBe("/lab/his");
    for (const kind of ["LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"] as const) {
      expect(FACILITY_NAVIGATION[kind][0].href).toBe("/lab/dashboard");
    }
  });

  it("links only to pages that exist", () => {
    for (const kind of kinds) {
      for (const item of FACILITY_NAVIGATION[kind]) {
        const route = item.href.split("?")[0];
        expect(existsSync(path.join(process.cwd(), "src/app", route, "page.tsx")), `${kind} ${item.href}`).toBe(true);
      }
    }
  });

  it("never repeats a destination", () => {
    for (const kind of kinds) {
      const hrefs = facilityNavigation(kind).map((i) => i.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
    }
  });

  it("keeps hospital operations out of the laboratory and pharmacy workspaces", () => {
    const hospitalOnly = ["/lab/admissions", "/lab/wards", "/lab/icu", "/lab/theatre", "/lab/emergency"];
    for (const href of hospitalOnly) {
      expect(LABORATORY_NAVIGATION.map((i) => i.href)).not.toContain(href);
      expect(PHARMACY_NAVIGATION.map((i) => i.href)).not.toContain(href);
    }
  });

  it("keeps specimen and diagnostic work queues in their own workspaces", () => {
    expect(LABORATORY_NAVIGATION.map((i) => i.href)).toContain("/lab/specimens");
    expect(DIAGNOSTIC_CENTRE_NAVIGATION.map((i) => i.href)).not.toContain("/lab/specimens");
    expect(DIAGNOSTIC_CENTRE_NAVIGATION.map((i) => i.href)).toContain("/lab/examinations");
    expect(LABORATORY_NAVIGATION.map((i) => i.href)).not.toContain("/lab/examinations");
  });

  it("gives pharmacy its dispensing and stock workflows, not clinical menus", () => {
    const pharmacy = PHARMACY_NAVIGATION.map((i) => i.href);
    expect(pharmacy).toContain("/lab/pharmacy/dispensing");
    expect(pharmacy).toContain("/lab/inventory-insights");
    expect(pharmacy).not.toContain("/lab/clinical-documents");
    expect(pharmacy).not.toContain("/lab/orders");
  });

  it("falls back to shared pages only when the facility kind is unknown", () => {
    const fallback = facilityNavigation(null).map((i) => i.href);
    expect(fallback).toEqual(["/lab/dashboard", "/lab/staff-management", "/lab/organization", "/settings"]);
  });

  it("keeps hospital clinical care reachable in one step", () => {
    expect(HOSPITAL_NAVIGATION.map((i) => i.href)).toContain("/lab/clinical-documents");
  });
});
