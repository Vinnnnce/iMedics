import {
  Activity, BadgeDollarSign, CreditCard, FileBarChart, GitCompareArrows, LayoutDashboard,
  Flag, LifeBuoy, Megaphone, Newspaper, RotateCcw, ShieldCheck, ShieldPlus, Stethoscope, Users, Video, Wallet, type LucideIcon,
} from "lucide-react";
import { CONSOLE_ICONS } from "@/components/superadmin/console-icons";
import { CONSOLE_LINKS } from "@/lib/superadmin/sections";
import type { AdminSection, AdminVerb } from "@/lib/superadmin/permissions";

export interface AdminLink {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Who sees it: staff with this permission, or Super Admins only. Leave out for everyone. */
  needs?: `${AdminSection}:${AdminVerb}` | "SUPER_ADMIN";
  /** Match only the exact path (the overview) instead of the whole subtree. */
  exact?: boolean;
  /** Shows the pending-verifications count. */
  badge?: boolean;
}

/**
 * The single source of truth for admin navigation. Each link asks for the same
 * permission as the page it opens; the page enforces it. Render through
 * `adminLinksFor`, which keeps only what the person may open.
 */
export const ADMIN_LINKS: AdminLink[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/super-admin", label: "Super Admin console", icon: ShieldPlus, needs: "SUPER_ADMIN", exact: true },
  { href: "/admin/control", label: "Master control", icon: ShieldCheck, needs: "SUPER_ADMIN" },
  { href: "/admin/verifications", label: "Verifications", icon: ShieldCheck, needs: "DOCTORS:APPROVE", badge: true },
  { href: "/admin/users", label: "Users", icon: Users, needs: "USERS:VIEW" },
  { href: "/admin/providers", label: "Providers", icon: Stethoscope, needs: "DOCTORS:VIEW" },
  { href: "/admin/payments", label: "Payments", icon: CreditCard, needs: "PAYMENTS:VIEW" },
  { href: "/admin/subscriptions", label: "Facility plans", icon: Wallet, needs: "SUBSCRIPTIONS:MANAGE" },
  { href: "/admin/refunds", label: "Refunds", icon: RotateCcw, needs: "PAYMENTS:APPROVE" },
  { href: "/admin/reconciliation", label: "Reconciliation", icon: GitCompareArrows, needs: "PAYMENTS:MANAGE" },
  { href: "/admin/commission", label: "Commission", icon: BadgeDollarSign, needs: "PAYMENTS:MANAGE" },
  { href: "/admin/reports", label: "Reports", icon: FileBarChart, needs: "ANALYTICS:VIEW" },
  { href: "/admin/activity", label: "Activity log", icon: Activity, needs: "AUDIT:VIEW" },
  { href: "/admin/support", label: "Support", icon: LifeBuoy, needs: "SUPPORT:VIEW" },
  { href: "/admin/calls", label: "Call quality", icon: Video, needs: "SUPPORT:VIEW" },
  { href: "/admin/profile-reports", label: "Profile reports", icon: Flag, needs: "DOCTORS:EDIT" },
  { href: "/admin/content", label: "Notices & ads", icon: Megaphone, needs: "WEBSITE:VIEW" },
  { href: "/admin/news", label: "News & podcasts", icon: Newspaper, needs: "WEBSITE:VIEW" },
];

export interface AdminNavAccess {
  superAdmin: boolean;
  permissions: readonly string[];
}

/** Console pages that already have an equivalent in ADMIN_LINKS. */
const COVERED_SECTIONS: readonly AdminSection[] = ["OVERVIEW", "USERS"];

/**
 * The links this person can use. Super Admins reach the console through its own link; other staff
 * get the console pages their role covers listed here, so they have one menu.
 */
export function adminLinksFor(access: AdminNavAccess | null | undefined): AdminLink[] {
  if (!access) return ADMIN_LINKS.filter((link) => !link.needs);
  const has = (key: string) => access.permissions.includes(key);
  const own = ADMIN_LINKS.filter((link) => !link.needs || (link.needs === "SUPER_ADMIN" ? access.superAdmin : has(link.needs)));
  if (access.superAdmin) return own;
  const consoleLinks = CONSOLE_LINKS
    .filter((link) => !COVERED_SECTIONS.includes(link.section) && has(`${link.section}:VIEW`))
    .map(({ href, label, icon }) => ({ href, label, icon: CONSOLE_ICONS[icon] }));
  return [...own, ...consoleLinks];
}
