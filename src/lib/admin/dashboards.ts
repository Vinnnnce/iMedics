import { can, type AdminSection, type AdminVerb } from "@/lib/superadmin/permissions";

/** Each dashboard panel and the permission that opens it. */
export const PANELS = {
  today: ["OVERVIEW", "VIEW"],
  verification: ["DOCTORS", "APPROVE"],
  support: ["SUPPORT", "VIEW"],
  calls: ["SUPPORT", "VIEW"],
  money: ["PAYMENTS", "VIEW"],
  quality: ["DOCTORS", "VIEW"],
  licences: ["DOCTORS", "VIEW"],
  onboarding: ["DOCTORS", "VIEW"],
  approvals: ["APPROVALS", "VIEW"],
  security: ["SECURITY", "VIEW"],
  system: ["SYSTEM_HEALTH", "VIEW"],
  content: ["WEBSITE", "VIEW"],
  growth: ["ANALYTICS", "VIEW"],
  activity: ["AUDIT", "VIEW"],
} as const satisfies Record<string, readonly [AdminSection, AdminVerb]>;
export type PanelId = keyof typeof PANELS;

/** What each internal team role sees first, in order. */
export const ROLE_DASHBOARDS: Record<string, readonly PanelId[]> = {
  SUPER_ADMIN: ["today", "verification", "support", "money", "security", "licences", "growth", "activity"],
  PLATFORM_ADMIN: ["today", "verification", "support", "money", "quality", "approvals", "growth", "activity"],
  OPERATIONS_MANAGER: ["today", "support", "calls", "quality", "money", "growth"],
  VERIFICATION_OFFICER: ["verification", "licences"],
  CUSTOMER_SUPPORT_OFFICER: ["support", "calls"],
  FINANCE_ADMIN: ["money", "growth"],
  CLINICAL_GOVERNANCE: ["quality", "licences", "approvals"],
  DATA_PROTECTION_OFFICER: ["security", "approvals", "activity"],
  CONTENT_MARKETING_OFFICER: ["content"],
  TECH_SUPPORT_OFFICER: ["system", "support"],
  QA_OFFICER: ["calls", "quality", "support"],
  ANALYTICS_ADMIN: ["growth", "today"],
  TRAINING_ADMIN: ["onboarding"],
};

/**
 * The panels for one person: their roles' panels in order, without repeats. A custom role has no
 * layout of its own, so it gets every panel its permissions open. Permissions always have the last
 * word, so an override that removes one also removes its panel.
 */
export function panelsFor(access: { superAdmin: boolean; roles: { key: string }[]; permissions: ReadonlySet<string> }): PanelId[] {
  const keys = access.superAdmin ? ["SUPER_ADMIN"] : access.roles.map((role) => role.key);
  const everything = Object.keys(PANELS) as PanelId[];
  const wanted = keys.length ? keys.flatMap((key) => ROLE_DASHBOARDS[key] ?? everything) : everything;
  return [...new Set(wanted)].filter((id) => can(access.permissions, PANELS[id][0], PANELS[id][1]));
}
