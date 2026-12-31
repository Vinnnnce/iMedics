import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getBottomNavigation, getRoleNavigation, PATIENT_ACCOUNT_NAVIGATION, PATIENT_HEALTH_LINKS } from "./navigation";
import { ROLE_POLICY } from "./roles";
import { getAllDoctorNavItems } from "./doctor-navigation";

describe("role-aware navigation", () => {
  it("does not assume a patient role before the account loads", () => {
    expect(getRoleNavigation(null)).toEqual([]);
    expect(getBottomNavigation(undefined)).toEqual([]);
  });
  it("does not expose patient clinical routes to admins", () => {
    expect(getRoleNavigation("ADMIN").some(item => item.href.startsWith("/patient") || item.href === "/dashboard")).toBe(false);
  });
  it("keeps all existing doctor sidebar destinations with real pages in the shared navigation", () => {
    const destinations = new Set(getRoleNavigation("DOCTOR").map(item => item.href));
    for (const { href } of getAllDoctorNavItems()) {
      if (existsSync(path.join(process.cwd(), "src/app", href, "page.tsx"))) {
        expect(destinations.has(href), href).toBe(true);
      }
    }
  });
  it("keeps the patient menu focused and groups supporting links under My Health or Account", () => {
    const primary = [
      ["/patient/dashboard", "Overview"],
      ["/patient/appointments", "Appointments"],
      ["/patient/case-file", "My health record"],
      ["/patient/consult", "Consultations"],
      ["/patient/results", "Results & reports"],
      ["/patient/prescriptions", "Prescriptions"],
      ["/patient/my-doctor", "My doctor"],
      ["/patient/find-care", "Find doctors"],
      ["/patient/orders", "Order"],
    ];
    const bottom = [
      ["/patient/dashboard", "Overview"],
      ["/patient/consult", "Consultations"],
      ["/patient/prescriptions", "Prescription"],
      ["/patient/orders", "Order"],
    ];
    expect(getRoleNavigation("PATIENT").map(({ href, label }) => [href, label])).toEqual(primary);
    expect(getBottomNavigation("PATIENT").map(({ href, label }) => [href, label])).toEqual(bottom);
    expect(PATIENT_ACCOUNT_NAVIGATION.map(({ href, label }) => [href, label])).toEqual([
      ["/profile", "Profile"],
      ["/settings", "Settings & privacy"],
      ["/payments", "Payments"],
    ]);
    expect(PATIENT_HEALTH_LINKS.map(({ href, label }) => [href, label])).toEqual([
      ["/patient/find-care", "Find doctors"],
      ["/patient/languages", "My languages"],
      ["/patient/dashboard", "Health overview"],
      ["/patient/appointments", "Appointments"],
      ["/patient/cases", "Care episodes"],
      ["/patient/caregivers", "Sharing and caregivers"],
      ["/patient/caregiving", "Care for someone"],
      ["/patient/history", "Health history"],
      ["/patient/results", "Test results"],
      ["/patient/diagnostics", "Diagnostics"],
      ["/patient/prescriptions", "Prescriptions"],
      ["/patient/reminders", "Medication reminders"],
      ["/patient/documents", "Documents"],
      ["/patient/safety", "Medical alerts"],
      ["/patient/connected-apps", "Connected apps"],
      ["/patient/emergency-profile", "Emergency profile"],
      ["/patient/case-reports?tab=documents", "Hospital documents"],
      ["/patient/case-reports", "Case reports"],
    ]);
  });
  it.each(["PATIENT", "DOCTOR", "LAB_SCIENTIST", "ADMIN"] as const)("has real desktop and mobile routes for %s", role => {
    // The patient dashboard is the patient's home route.
    if (role !== "PATIENT") expect(getRoleNavigation(role)[0].href).toBe(ROLE_POLICY[role].dashboard);
    expect(getBottomNavigation(role)[0].href).toBe(ROLE_POLICY[role].dashboard);
    for (const item of [
      ...getRoleNavigation(role),
      ...getBottomNavigation(role),
      ...(role === "PATIENT" ? [...PATIENT_ACCOUNT_NAVIGATION, ...PATIENT_HEALTH_LINKS] : []),
    ]) {
      // Tab links carry a ?tab= query; the route itself is what must exist.
      const route = item.href.split("?")[0];
      expect(existsSync(path.join(process.cwd(), "src/app", route, "page.tsx")), item.href).toBe(true);
    }
  });
});
