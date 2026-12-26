import {
  Activity, BarChart3, BedDouble, Bell, Building2, Calendar, ClipboardList,
  FileText, FlaskConical, FolderOpen, LayoutDashboard, Pill, Receipt, Settings, Shield,
  Stethoscope, Store, Syringe, UserCog, Users,
} from "lucide-react";
import type { NavItem } from "./navigation";

/**
 * Facility workspaces.
 *
 * Each facility kind has its own information architecture. A hospital never
 * inherits specimen accessioning or pharmacy stock menus; a laboratory never
 * inherits ward, theatre or ICU navigation. Every entry below is an existing
 * server-authorised page whose own guard allows that facility kind — the menu
 * only reflects that decision, it never grants access.
 *
 * Keep each list focused on frequent operational work. Cross-cutting
 * configuration belongs under the facility settings page, and personal
 * account controls live in the account menu.
 */

const overview: NavItem = { href: "/lab/dashboard", label: "Overview", icon: LayoutDashboard };

const analytics: NavItem = { href: "/lab/analytics", label: "Reports & analytics", icon: BarChart3 };
const billing: NavItem = { href: "/lab/billing", label: "Billing & accounts", icon: Receipt };
const staff: NavItem = { href: "/lab/staff-management", label: "Staff & access", icon: Users };
const settings: NavItem = { href: "/settings", label: "Account settings", icon: Settings };

export const HOSPITAL_NAVIGATION: readonly NavItem[] = [
  { href: "/lab/dashboard", label: "Hospital overview", icon: LayoutDashboard },
  { href: "/lab/his", label: "Hospital information system", icon: LayoutDashboard },
  { href: "/lab/registration", label: "Patients & registration", icon: ClipboardList },
  { href: "/lab/admissions", label: "Admissions", icon: BedDouble },
  { href: "/lab/encounters", label: "Encounters & queues", icon: Activity },
  { href: "/lab/hospital-structure", label: "Departments & wards", icon: Building2 },
  { href: "/lab/clinical-documents", label: "Clinical care", icon: FileText },
  { href: "/lab/bookings", label: "Appointments & queue", icon: Calendar },
  { href: "/lab/investigations", label: "Laboratory orders", icon: FlaskConical },
  { href: "/lab/imaging", label: "Diagnostic imaging", icon: Stethoscope },
  { href: "/lab/pharmacy", label: "Pharmacy & medication", icon: Pill },
  { href: "/lab/nursing", label: "Nursing & care teams", icon: Syringe },
  { href: "/lab/theatre", label: "Theatre & procedures", icon: Activity },
  { href: "/lab/icu", label: "ICU & critical care", icon: Bell },
  { href: "/lab/referrals", label: "Referrals & transfers", icon: FolderOpen },
  analytics,
  staff,
  billing,
  { href: "/lab/hospital-settings", label: "Hospital settings", icon: Settings },
];

export const LABORATORY_NAVIGATION: readonly NavItem[] = [
  overview,
  { href: "/lab/orders", label: "Worklist & orders", icon: ClipboardList },
  { href: "/lab/specimens", label: "Specimen management", icon: FlaskConical },
  { href: "/lab/results-reports", label: "Testing & results", icon: ClipboardList },
  { href: "/lab/results-reports/critical", label: "Critical results", icon: Bell },
  { href: "/lab/results-reports/catalogue", label: "Test catalogue", icon: FileText },
  { href: "/lab/lab-equipment", label: "Quality & equipment", icon: Shield },
  { href: "/lab/staff-management", label: "Laboratory staff", icon: Users },
  analytics,
  billing,
  { href: "/lab/organization", label: "Laboratory settings", icon: Settings },
];

export const DIAGNOSTIC_CENTRE_NAVIGATION: readonly NavItem[] = [
  overview,
  { href: "/lab/referrals", label: "Referrals & requests", icon: FolderOpen },
  { href: "/lab/bookings", label: "Appointments & scheduling", icon: Calendar },
  { href: "/lab/examinations", label: "Modality worklists", icon: Stethoscope },
  { href: "/lab/imaging", label: "Imaging & PACS", icon: Activity },
  { href: "/lab/clinical-documents", label: "Reporting & documents", icon: FileText },
  { href: "/lab/results-reports/critical", label: "Critical findings", icon: Bell },
  { href: "/lab/staff-management", label: "Staff & rosters", icon: Users },
  analytics,
  billing,
  { href: "/lab/organization", label: "Diagnostic settings", icon: Settings },
];

export const PHARMACY_NAVIGATION: readonly NavItem[] = [
  overview,
  { href: "/lab/pharmacy", label: "Prescriptions & verification", icon: Pill },
  { href: "/lab/pharmacy/dispensing", label: "Dispensing", icon: ClipboardList },
  { href: "/lab/inventory-insights", label: "Inventory & stock", icon: Store },
  analytics,
  { href: "/lab/staff-management", label: "Staff & permissions", icon: Users },
  billing,
  { href: "/lab/organization", label: "Pharmacy settings", icon: Settings },
];

export type FacilityNavigationKind = "HOSPITAL" | "LABORATORY" | "DIAGNOSTIC_CENTRE" | "PHARMACY";

export const FACILITY_NAVIGATION: Record<FacilityNavigationKind, readonly NavItem[]> = {
  HOSPITAL: HOSPITAL_NAVIGATION,
  LABORATORY: LABORATORY_NAVIGATION,
  DIAGNOSTIC_CENTRE: DIAGNOSTIC_CENTRE_NAVIGATION,
  PHARMACY: PHARMACY_NAVIGATION,
};

/**
 * Fallback for a legacy facility whose kind cannot be resolved. Deliberately
 * narrow: shared pages only, so no workspace is shown links that may belong to
 * another facility type.
 */
export const FACILITY_FALLBACK_NAVIGATION: readonly NavItem[] = [
  overview,
  { href: "/lab/staff-management", label: "Staff & access", icon: Users },
  { href: "/lab/organization", label: "Facility settings", icon: UserCog },
  settings,
];

/** Deduplicate by href so a workspace never shows the same destination twice. */
export function facilityNavigation(kind: FacilityNavigationKind | null | undefined): readonly NavItem[] {
  const items = kind ? FACILITY_NAVIGATION[kind] : FACILITY_FALLBACK_NAVIGATION;
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.href)) return false;
    seen.add(item.href);
    return true;
  });
}
