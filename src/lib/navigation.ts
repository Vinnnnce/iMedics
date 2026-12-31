import {
  BarChart3, BedDouble, Bell, Briefcase, Building2, Calendar, CalendarClock, ClipboardList, CreditCard, FileText, HelpCircle,
  FlaskConical, FolderOpen, Home, IdCard, LayoutDashboard, MessageSquare, Pill, Receipt, Search, Settings, Store,
  Share2, Shield, Sparkles, Stethoscope, Tags, UserCog, User, Users, Wallet, HeartPulse, Link2, type LucideIcon,
} from "lucide-react";
import type { Role } from "@prisma/client";
import { doctorAssistantEnabled } from "./assistant/features";
import { ROLE_POLICY } from "./roles";

export interface NavItem { href: string; label: string; icon: LucideIcon; /** Shown under "More". */ secondary?: boolean }

/** Mobile quick links, chosen per facility kind so no workspace inherits another's queue. */
function facilityQuickLinks(kind?: "HOSPITAL" | "LABORATORY" | "DIAGNOSTIC_CENTRE" | "PHARMACY" | null): readonly NavItem[] {
  const home = { href: "/lab/dashboard", label: "Home", icon: LayoutDashboard };
  switch (kind) {
    case "HOSPITAL": return [home, { href: "/lab/admissions", label: "Admissions", icon: BedDouble }, { href: "/lab/clinical-documents", label: "Clinical", icon: FileText }, { href: "/lab/icu", label: "ICU", icon: Bell }];
    case "LABORATORY": return [home, { href: "/lab/orders", label: "Orders", icon: ClipboardList }, { href: "/lab/specimens", label: "Specimens", icon: FlaskConical }, { href: "/lab/results-reports/critical", label: "Critical", icon: Bell }];
    case "DIAGNOSTIC_CENTRE": return [home, { href: "/lab/bookings", label: "Schedule", icon: Calendar }, { href: "/lab/examinations", label: "Worklists", icon: ClipboardList }, { href: "/lab/imaging", label: "Imaging", icon: FileText }];
    case "PHARMACY": return [home, { href: "/lab/pharmacy", label: "Prescriptions", icon: Pill }, { href: "/lab/pharmacy/dispensing", label: "Dispensing", icon: ClipboardList }, { href: "/lab/inventory-insights", label: "Stock", icon: Store }];
    default: return [home, { href: "/lab/staff-management", label: "Staff", icon: Users }, { href: "/lab/organization", label: "Settings", icon: UserCog }];
  }
}
const profile: NavItem = { href: "/profile", label: "Profile", icon: User };
const settings: NavItem = { href: "/settings", label: "Settings", icon: Settings };

export const PATIENT_ACCOUNT_NAVIGATION: readonly NavItem[] = [
  profile,
  { href: "/settings", label: "Settings & privacy", icon: Settings },
  { href: "/payments", label: "Payments", icon: Receipt },
];

export const PATIENT_HEALTH_LINKS: readonly NavItem[] = [
  { href: "/patient/find-care", label: "Find doctors", icon: Search },
  { href: "/patient/languages", label: "My languages", icon: MessageSquare },
  { href: "/patient/dashboard", label: "Health overview", icon: LayoutDashboard },
  { href: "/patient/appointments", label: "Appointments", icon: Calendar },
  { href: "/patient/cases", label: "Care episodes", icon: FolderOpen },
  { href: "/patient/caregivers", label: "Sharing and caregivers", icon: Users },
  { href: "/patient/caregiving", label: "Care for someone", icon: Users },
  { href: "/patient/history", label: "Health history", icon: ClipboardList },
  { href: "/patient/results", label: "Test results", icon: FlaskConical },
  { href: "/patient/diagnostics", label: "Diagnostics", icon: Stethoscope },
  { href: "/patient/prescriptions", label: "Prescriptions", icon: Pill },
  { href: "/patient/reminders", label: "Medication reminders", icon: Bell },
  { href: "/patient/documents", label: "Documents", icon: FileText },
  { href: "/patient/safety", label: "Medical alerts", icon: Shield },
  { href: "/patient/connected-apps", label: "Connected apps", icon: Link2 },
  { href: "/patient/emergency-profile", label: "Emergency profile", icon: HeartPulse },
  { href: "/patient/case-reports?tab=documents", label: "Hospital documents", icon: FileText },
  { href: "/patient/case-reports", label: "Case reports", icon: FileText },
];

/**
 * Role-aware primary navigation. Every entry must resolve to a real route
 * (enforced by navigation.test.ts); less frequent patient links live in My Health
 * or PATIENT_ACCOUNT_NAVIGATION.
 */
export const ROLE_NAVIGATION: Record<Role, readonly NavItem[]> = {
  PATIENT: [
    { href: "/patient/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/patient/appointments", label: "Appointments", icon: Calendar },
    { href: "/patient/case-file", label: "My health record", icon: FolderOpen },
    { href: "/patient/consult", label: "Consultations", icon: MessageSquare },
    { href: "/patient/results", label: "Results & reports", icon: FlaskConical },
    { href: "/patient/prescriptions", label: "Prescriptions", icon: Pill },
    { href: "/patient/my-doctor", label: "My doctor", icon: Stethoscope },
    { href: "/patient/find-care", label: "Find doctors", icon: Search },
    { href: "/patient/orders", label: "Order", icon: ClipboardList },
  ],
  DOCTOR: [
    { href: "/doctor/dashboard", label: "Home", icon: LayoutDashboard },
    { href: "/doctor/booking-requests", label: "Appointments", icon: Calendar },
    { href: "/doctor/consultations", label: "Consultations", icon: ClipboardList },
    { secondary: true, href: "/doctor/referrals", label: "Referrals", icon: Share2 },
    { href: "/doctor/patients", label: "My Patients", icon: Users },
    { href: "/doctor/lab-requests", label: "Results & Reports", icon: FlaskConical },
    { href: "/doctor/chat", label: "Messages", icon: MessageSquare },
    { href: "/doctor/schedule", label: "Schedule", icon: CalendarClock },
    { secondary: true, href: "/doctor/languages", label: "Languages", icon: MessageSquare },
    { secondary: true, href: "/doctor/subscription", label: "Subscription", icon: CreditCard },
    { secondary: true, href: "/doctor/analytics", label: "Analytics", icon: BarChart3 },
    { secondary: true, href: "/doctor/performance", label: "My performance", icon: BarChart3 },
    ...(doctorAssistantEnabled() ? [{ href: "/doctor/assistant", label: "Assistant", icon: Sparkles }] : []),
    { secondary: true, href: "/doctor/ai-tools", label: "AI Review", icon: Sparkles },
    { secondary: true, href: "/doctor/diagnostics", label: "Upload Media", icon: FileText },
    { secondary: true, href: "/doctor/services", label: "Services", icon: Briefcase },
    { secondary: true, href: "/doctor/fees", label: "Fees", icon: Tags },
    { secondary: true, href: "/doctor/letterheads", label: "Letterheads", icon: FileText },
    { secondary: true, href: "/doctor/portfolio", label: "Portfolio", icon: FolderOpen },
    { secondary: true, href: "/doctor/admit", label: "Care Roster", icon: Building2 },
    { secondary: true, href: "/doctor/profile", label: "My Profile", icon: IdCard },
    { secondary: true, href: "/payments", label: "Payments & Earnings", icon: Wallet },
    { ...settings, secondary: true },
    { secondary: true, href: "/help", label: "Help", icon: HelpCircle },
  ],
  // Facility accounts receive their workspace menu from `facility-navigation.ts`,
  // selected by facility kind (hospital, laboratory, diagnostic centre or
  // pharmacy). This entry is only a fallback when the kind is unknown, so it
  // stays deliberately small and shared.
  LAB_SCIENTIST: [
    { href: "/lab/dashboard", label: "Home", icon: LayoutDashboard },
    { href: "/lab/staff-management", label: "Staff & access", icon: Users },
    { href: "/lab/organization", label: "Facility settings", icon: UserCog },
    settings,
    profile,
  ],
  ADMIN: [
    { href: "/admin/dashboard", label: "Home", icon: LayoutDashboard },
    { href: "/admin", label: "Admin Panel", icon: Shield },
    { href: "/workspace", label: "Operations", icon: ClipboardList },
    settings,
    profile,
  ],
};
export function getRoleNavigation(role: Role | null | undefined): readonly NavItem[] {
  return role ? ROLE_NAVIGATION[role] : [];
}
export function getBottomNavigation(
  role: Role | null | undefined,
  facilityKind?: "HOSPITAL" | "LABORATORY" | "DIAGNOSTIC_CENTRE" | "PHARMACY" | null,
): readonly NavItem[] {
  if (!role) return [];
  const home = { href: ROLE_POLICY[role].dashboard, label: "Home", icon: Home };
  switch (role) {
    case "PATIENT": return [
      { href: "/patient/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/patient/consult", label: "Consultations", icon: MessageSquare },
      { href: "/patient/prescriptions", label: "Prescription", icon: Pill },
      { href: "/patient/orders", label: "Order", icon: ClipboardList },
    ];
    case "DOCTOR": return [home, { href: "/doctor/booking-requests", label: "Visits", icon: Calendar }, { href: "/doctor/patients", label: "Patients", icon: Users }, { href: "/doctor/chat", label: "Messages", icon: MessageSquare }];
    case "LAB_SCIENTIST": return facilityQuickLinks(facilityKind);
    case "ADMIN": return [home, { href: "/admin", label: "Admin", icon: Shield }, { href: "/workspace", label: "Ops", icon: ClipboardList }, profile];
  }
}