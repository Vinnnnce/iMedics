import type { Role } from "@prisma/client";
import { getRoleNavigation, type NavItem } from "./navigation";
import { facilityNavigation, type FacilityNavigationKind } from "./facility-navigation";
import { adminLinksFor, type AdminNavAccess } from "@/components/admin/admin-links";

export type FacilityKind = "HOSPITAL" | "LABORATORY" | "DIAGNOSTIC_CENTRE" | "PHARMACY";

/**
 * The menu for an account. Administrators use the shared admin link list so the
 * app menu and the admin sidebar never drift. Facility accounts get the
 * information architecture of their own facility kind — four distinct
 * workspaces rather than one generic, overloaded dashboard.
 *
 * This only shapes the menu. Every page and API route enforces the facility
 * kind and permissions on the server.
 */
export function visibleNavigation(
  role: Role | null | undefined,
  facilityKind: FacilityKind | null | undefined,
  adminAccess?: AdminNavAccess | null,
): readonly NavItem[] {
  if (role === "ADMIN") return adminLinksFor(adminAccess).map(({ href, label, icon }) => ({ href, label, icon }));
  if (role === "LAB_SCIENTIST") {
    return facilityNavigation(facilityKind as FacilityNavigationKind | null | undefined);
  }
  return getRoleNavigation(role);
}
