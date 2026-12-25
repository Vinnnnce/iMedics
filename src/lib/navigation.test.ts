import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getBottomNavigation, getRoleNavigation, PATIENT_ACCOUNT_NAVIGATION, PATIENT_HEALTH_LINKS } from "./navigation";
import { ROLE_POLICY } from "./roles";

describe("role-aware navigation", () => {
  it("does not assume a patient role before the account loads", () => {
    expect(getRoleNavigation(null)).toEqual([]);
    expect(getBottomNavigation(undefined)).toEqual([]);
  });
  it("does not expose patient clinical routes to admins", () => {
    expect(getRoleNavigation("ADMIN").some(item => item.href.startsWith("/patient") || item.href === "/dashboard")).toBe(false);
  });
  it("keeps the patient menu focused and groups supporting links under My Health or Account", () => {
    // Blueprint §5 sidebar, in order.
    const primary = [
      ["/patient/consult", "Consultations"],
      ["/patient/my-doctor", "My doctor"],
      ["/patient/find-care", "Find care"],
      ["/pharmacies", "Pharmacy"],
      ["/patient/prescriptions", "Prescription"],
      ["/patient/orders", "Order"],
    ];
    const bottom = [
      ["/patient/case-file", "Case file"],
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
      ["/patient/find-care", "Find healthcare services"],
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
      ["/patient/case-reports?tab=documents", "Hospital documents"],
      ["/patient/case-reports", "Case reports"],
    ]);
  });
  it.each(["PATIENT", "DOCTOR", "LAB_SCIENTIST", "ADMIN"] as const)("has real desktop and mobile routes for %s", role => {
    // The blueprint's patient sidebar has no "Home" entry: home is the case file, reached from the
    // logo and the first bottom-navigation item.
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
