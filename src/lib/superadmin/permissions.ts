/**
 * Super Admin Control Centre — permission catalog and pure resolution logic.
 *
 * Permissions are "SECTION:VERB" keys. The catalog is the single source of
 * truth shared by the API enforcement (lib/superadmin/access.ts), the
 * navigation filter and the Role Builder UI. Nothing here grants clinical
 * privileges: patient records, prescriptions, results and clinical documents
 * remain governed by the facility staff / StaffPatientAccess /
 * ClinicalPrivilege models and platform policies.
 */

export const ADMIN_SECTIONS = [
  "OVERVIEW", "USERS", "TEAM", "ROLES", "APPROVALS", "FACILITIES", "DEPARTMENTS",
  "GOVERNANCE", "DOCUMENTS", "PATIENT_ACCOUNTS", "DOCTORS", "NURSING", "LABORATORY",
  "RADIOLOGY", "PHARMACY", "MODULES", "SUBSCRIPTIONS", "AI", "INTEGRATIONS",
  "ANALYTICS", "SECURITY", "AUDIT", "DATA_GOVERNANCE", "NOTIFICATIONS", "SYSTEM_HEALTH", "SETTINGS", "WEBSITE",
  "PAYMENTS", "SUPPORT",
] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

/** Independently configurable operations per module (spec §4.1). */
export const ADMIN_VERBS = [
  "VIEW", "CREATE", "EDIT", "DELETE", "APPROVE", "REJECT", "SIGN", "RELEASE",
  "DOWNLOAD", "PRINT", "EXPORT", "ASSIGN", "CONFIGURE", "MANAGE", "AUDIT",
] as const;
export type AdminVerb = (typeof ADMIN_VERBS)[number];

/** Which verbs are meaningful for each section (VIEW is always required). */
export const SECTION_VERBS: Record<AdminSection, readonly AdminVerb[]> = {
  OVERVIEW: ["VIEW", "EXPORT"],
  USERS: ["VIEW", "CREATE", "EDIT", "DELETE", "EXPORT", "AUDIT"],
  TEAM: ["VIEW", "CREATE", "EDIT", "DELETE", "ASSIGN", "MANAGE", "AUDIT"],
  ROLES: ["VIEW", "CREATE", "EDIT", "DELETE", "ASSIGN", "CONFIGURE", "MANAGE", "AUDIT"],
  APPROVALS: ["VIEW", "CREATE", "EDIT", "APPROVE", "REJECT", "MANAGE"],
  FACILITIES: ["VIEW", "CREATE", "EDIT", "DELETE", "APPROVE", "REJECT", "EXPORT", "AUDIT"],
  DEPARTMENTS: ["VIEW", "CREATE", "EDIT", "DELETE", "CONFIGURE", "MANAGE"],
  GOVERNANCE: ["VIEW", "CONFIGURE", "APPROVE", "AUDIT"],
  DOCUMENTS: ["VIEW", "CREATE", "EDIT", "DELETE", "APPROVE", "SIGN", "RELEASE", "DOWNLOAD", "PRINT", "EXPORT", "CONFIGURE"],
  PATIENT_ACCOUNTS: ["VIEW", "EDIT", "EXPORT", "AUDIT"],
  DOCTORS: ["VIEW", "EDIT", "APPROVE", "REJECT", "EXPORT", "AUDIT"],
  NURSING: ["VIEW", "EXPORT"],
  LABORATORY: ["VIEW", "EXPORT"],
  RADIOLOGY: ["VIEW", "EXPORT"],
  PHARMACY: ["VIEW", "EXPORT"],
  MODULES: ["VIEW", "CONFIGURE", "MANAGE"],
  SUBSCRIPTIONS: ["VIEW", "CREATE", "EDIT", "DELETE", "EXPORT", "MANAGE"],
  AI: ["VIEW", "CONFIGURE", "MANAGE"],
  INTEGRATIONS: ["VIEW", "CONFIGURE", "MANAGE"],
  ANALYTICS: ["VIEW", "EXPORT"],
  SECURITY: ["VIEW", "CREATE", "EDIT", "MANAGE", "AUDIT"],
  AUDIT: ["VIEW", "EXPORT"],
  DATA_GOVERNANCE: ["VIEW", "CONFIGURE", "EXPORT", "MANAGE"],
  NOTIFICATIONS: ["VIEW", "CREATE", "EDIT", "MANAGE"],
  SYSTEM_HEALTH: ["VIEW", "MANAGE"],
  SETTINGS: ["VIEW", "CONFIGURE"],
  WEBSITE: ["VIEW", "CREATE", "EDIT", "DELETE", "APPROVE", "CONFIGURE", "MANAGE", "AUDIT"],
  PAYMENTS: ["VIEW", "APPROVE", "EXPORT", "MANAGE"],
  SUPPORT: ["VIEW", "EDIT"],
};

export function permissionKey(section: AdminSection, verb: AdminVerb) {
  return `${section}:${verb}` as const;
}
export function isValidPermissionKey(key: string): key is `${AdminSection}:${AdminVerb}` {
  const [s, v] = key.split(":");
  return (ADMIN_SECTIONS as readonly string[]).includes(s) && (ADMIN_VERBS as readonly string[]).includes(v);
}
export function allPermissionKeys(): string[] {
  return ADMIN_SECTIONS.flatMap((s) => SECTION_VERBS[s].map((v) => permissionKey(s, v)));
}

export interface ResolvedRoleGrant {
  roleKeys: string[];
  permissionKeys: string[];
}
export interface ResolvedOverride {
  permissionKey: string;
  effect: "GRANT" | "DENY";
  expiresAt: Date | null;
}

/**
 * Pure permission resolver used by the API enforcement and by the tests.
 * DENY overrides always win over GRANT overrides and role permissions.
 * An unexpired membership/assignment contributes; expired or revoked ones do not.
 */
export function resolvePermissions(input: {
  superAdmin: boolean;
  grants: ResolvedRoleGrant[];
  overrides: ResolvedOverride[];
  now?: Date;
}): Set<string> {
  if (input.superAdmin) return new Set(allPermissionKeys());
  const now = input.now ?? new Date();
  const allowed = new Set<string>();
  for (const grant of input.grants) {
    for (const key of grant.permissionKeys) {
      if (isValidPermissionKey(key)) allowed.add(key);
    }
  }
  for (const o of input.overrides) {
    if (!isValidPermissionKey(o.permissionKey)) continue;
    if (o.expiresAt && o.expiresAt <= now) continue;
    if (o.effect === "DENY") allowed.delete(o.permissionKey);
    else allowed.add(o.permissionKey);
  }
  return allowed;
}

export function can(permissions: ReadonlySet<string>, section: AdminSection, verb: AdminVerb) {
  return permissions.has(permissionKey(section, verb));
}
export function visibleSections(permissions: ReadonlySet<string>): AdminSection[] {
  return ADMIN_SECTIONS.filter((s) => can(permissions, s, "VIEW"));
}

// ---------------------------------------------------------------------------
// The internal Medic1905 team. The database copy (seeded by migration) is what is
// enforced, and a Super Admin can adjust it in Roles & Permissions. Facility staff
// roles are a separate system (FacilityStaff).
// ---------------------------------------------------------------------------

export const DEFAULT_DEPARTMENTS: { key: string; name: string; description: string; rank: number }[] = [
  { key: "EXECUTIVE", name: "Executive Leadership", description: "Platform owner, deputy, chief officers and master governance.", rank: 0 },
  { key: "PLATFORM_ADMIN", name: "Platform Administration", description: "Platform configuration and operations.", rank: 10 },
  { key: "TECH_SUPPORT", name: "Technical Support", description: "Technical support and troubleshooting.", rank: 20 },
  { key: "USER_FACILITY", name: "User & Facility Management", description: "Accounts, verification and facility registration.", rank: 30 },
  { key: "CLINICAL_GOVERNANCE", name: "Clinical Governance", description: "Clinical standards, informatics and governance.", rank: 40 },
  { key: "FINANCE", name: "Finance & Subscriptions", description: "Billing, subscriptions and payments.", rank: 50 },
  { key: "SECURITY_COMPLIANCE", name: "Security & Compliance", description: "Security policies, privacy and compliance reviews.", rank: 60 },
  { key: "DATA_ANALYTICS", name: "Data & Analytics", description: "Reports, usage statistics and analytics.", rank: 70 },
  { key: "TRAINING", name: "Training & Onboarding", description: "User onboarding and training.", rank: 80 },
  { key: "QA", name: "Quality Assurance", description: "Testing, quality and issue tracking.", rank: 90 },
  { key: "INTEGRATIONS", name: "Integrations & API Management", description: "API and external system integrations.", rank: 100 },
  { key: "CONTENT", name: "Content & Marketing", description: "Website, news, notices and campaigns.", rank: 110 },
];

const p = (s: AdminSection, ...verbs: AdminVerb[]) => verbs.map((v) => permissionKey(s, v));

export interface RoleSeed {
  key: string;
  name: string;
  description: string;
  departmentKey: string;
  permissions: string[];
}

export const DEFAULT_ROLES: RoleSeed[] = [
  {
    key: "SUPER_ADMIN", name: "Super Admin", departmentKey: "EXECUTIVE",
    description: "Full platform control. Needs an explicit Super Administrator grant; the role alone opens nothing.",
    permissions: allPermissionKeys(),
  },
  {
    key: "PLATFORM_ADMIN", name: "Admin", departmentKey: "PLATFORM_ADMIN",
    description: "Day-to-day administration. Cannot change roles, settings, modules or account status, and cannot move money.",
    permissions: [
      ...p("OVERVIEW", "VIEW", "EXPORT"), ...p("USERS", "VIEW", "EXPORT"), ...p("PATIENT_ACCOUNTS", "VIEW"),
      ...p("DOCTORS", "VIEW", "EDIT", "APPROVE", "REJECT"), ...p("FACILITIES", "VIEW"), ...p("DEPARTMENTS", "VIEW", "CREATE", "EDIT"),
      ...p("SUPPORT", "VIEW", "EDIT"), ...p("PAYMENTS", "VIEW"), ...p("SUBSCRIPTIONS", "VIEW"),
      ...p("WEBSITE", "VIEW", "CREATE", "EDIT", "DELETE"), ...p("NOTIFICATIONS", "VIEW", "CREATE", "EDIT"),
      ...p("ANALYTICS", "VIEW"), ...p("SYSTEM_HEALTH", "VIEW"), ...p("AUDIT", "VIEW"), ...p("TEAM", "VIEW"), ...p("APPROVALS", "VIEW"),
    ],
  },
  {
    key: "OPERATIONS_MANAGER", name: "Operations Manager", departmentKey: "PLATFORM_ADMIN",
    description: "Oversees daily operations: support, providers, calls and reports.",
    permissions: [
      ...p("OVERVIEW", "VIEW"), ...p("USERS", "VIEW"), ...p("DOCTORS", "VIEW", "EDIT"), ...p("FACILITIES", "VIEW"), ...p("SUPPORT", "VIEW", "EDIT"),
      ...p("PAYMENTS", "VIEW"), ...p("NOTIFICATIONS", "VIEW", "CREATE", "EDIT"), ...p("ANALYTICS", "VIEW"), ...p("SYSTEM_HEALTH", "VIEW"),
    ],
  },
  {
    key: "VERIFICATION_OFFICER", name: "Verification Officer", departmentKey: "USER_FACILITY",
    description: "Reviews applications and identity documents, and approves or returns them.",
    permissions: [...p("OVERVIEW", "VIEW"), ...p("DOCTORS", "VIEW", "APPROVE", "REJECT"), ...p("FACILITIES", "VIEW", "APPROVE", "REJECT")],
  },
  {
    key: "CUSTOMER_SUPPORT_OFFICER", name: "Customer Support Officer", departmentKey: "USER_FACILITY",
    description: "Answers support tickets and looks up basic account details.",
    permissions: [...p("OVERVIEW", "VIEW"), ...p("SUPPORT", "VIEW", "EDIT"), ...p("USERS", "VIEW")],
  },
  {
    key: "FINANCE_ADMIN", name: "Finance Officer", departmentKey: "FINANCE",
    description: "Payments, refunds, reconciliation, payouts, commission and plans.",
    permissions: [
      ...p("OVERVIEW", "VIEW"), ...p("PAYMENTS", "VIEW", "APPROVE", "EXPORT", "MANAGE"),
      ...p("SUBSCRIPTIONS", "VIEW", "CREATE", "EDIT", "EXPORT", "MANAGE"), ...p("ANALYTICS", "VIEW", "EXPORT"),
    ],
  },
  {
    key: "CLINICAL_GOVERNANCE", name: "Medical Director", departmentKey: "CLINICAL_GOVERNANCE",
    description: "Clinical standards, doctor oversight, reviews and profile reports. No patient records.",
    permissions: [
      ...p("OVERVIEW", "VIEW"), ...p("GOVERNANCE", "VIEW", "CONFIGURE", "APPROVE", "AUDIT"), ...p("DOCUMENTS", "VIEW", "APPROVE", "CONFIGURE"),
      ...p("DOCTORS", "VIEW", "EDIT", "AUDIT"), ...p("DEPARTMENTS", "VIEW", "CREATE", "EDIT"), ...p("APPROVALS", "VIEW", "APPROVE", "REJECT"),
    ],
  },
  {
    key: "DATA_PROTECTION_OFFICER", name: "Data Protection and Security Officer", departmentKey: "SECURITY_COMPLIANCE",
    description: "Audit logs, security incidents, privacy and data governance.",
    permissions: [
      ...p("OVERVIEW", "VIEW"), ...p("DATA_GOVERNANCE", "VIEW", "CONFIGURE", "EXPORT", "MANAGE"), ...p("SECURITY", "VIEW", "CREATE", "EDIT", "MANAGE", "AUDIT"),
      ...p("AUDIT", "VIEW", "EXPORT"), ...p("USERS", "VIEW"), ...p("SYSTEM_HEALTH", "VIEW"), ...p("APPROVALS", "VIEW", "APPROVE", "REJECT"),
    ],
  },
  {
    key: "CONTENT_MARKETING_OFFICER", name: "Content and Marketing Officer", departmentKey: "CONTENT",
    description: "Website pages, news, podcasts, notices and adverts.",
    permissions: [...p("OVERVIEW", "VIEW"), ...p("WEBSITE", "VIEW", "CREATE", "EDIT", "DELETE"), ...p("NOTIFICATIONS", "VIEW", "CREATE", "EDIT")],
  },
  {
    key: "TECH_SUPPORT_OFFICER", name: "Technical Support Officer", departmentKey: "TECH_SUPPORT",
    description: "Technical tickets, system health and integrations.",
    permissions: [...p("OVERVIEW", "VIEW"), ...p("SUPPORT", "VIEW", "EDIT"), ...p("SYSTEM_HEALTH", "VIEW"), ...p("INTEGRATIONS", "VIEW"), ...p("USERS", "VIEW")],
  },
  {
    key: "QA_OFFICER", name: "Quality Assurance Officer", departmentKey: "QA",
    description: "Checks the quality of calls, reviews and service. Read-only.",
    permissions: [...p("OVERVIEW", "VIEW"), ...p("SUPPORT", "VIEW"), ...p("DOCTORS", "VIEW"), ...p("SYSTEM_HEALTH", "VIEW")],
  },
  {
    key: "ANALYTICS_ADMIN", name: "Data Analyst", departmentKey: "DATA_ANALYTICS",
    description: "Reports and analytics. Read-only.",
    permissions: [...p("OVERVIEW", "VIEW", "EXPORT"), ...p("ANALYTICS", "VIEW", "EXPORT")],
  },
  {
    key: "TRAINING_ADMIN", name: "Training and Onboarding Officer", departmentKey: "TRAINING",
    description: "Helps doctors and staff get started.",
    permissions: [...p("OVERVIEW", "VIEW"), ...p("USERS", "VIEW"), ...p("DOCTORS", "VIEW"), ...p("NOTIFICATIONS", "VIEW", "CREATE")],
  },
];

/** Default approval gates (spec §18). Sensible defaults; fully configurable. */
export const DEFAULT_APPROVAL_WORKFLOWS: {
  actionKey: string; name: string; description: string;
  approverRoleKey: string; secondApproverRoleKey: string | null; requiresReauth: boolean;
}[] = [
  { actionKey: "CREATE_ADMIN_ACCOUNT", name: "Create ordinary admin account", description: "A Super Admin must approve new internal administrator accounts before activation.", approverRoleKey: "SUPER_ADMIN", secondApproverRoleKey: null, requiresReauth: true },
  { actionKey: "ASSIGN_PRIVILEGED_ROLE", name: "Assign privileged admin role", description: "Only the Super Admin may approve assignment of privileged administrative roles.", approverRoleKey: "SUPER_ADMIN", secondApproverRoleKey: null, requiresReauth: true },
  { actionKey: "CHANGE_GLOBAL_PERMISSIONS", name: "Change global permissions", description: "Dual approval: Super Admin plus the Data Protection and Security Officer.", approverRoleKey: "SUPER_ADMIN", secondApproverRoleKey: "DATA_PROTECTION_OFFICER", requiresReauth: true },
  { actionKey: "SUSPEND_FACILITY", name: "Suspend a healthcare facility", description: "A Super Admin approves; the suspension is reviewed afterwards.", approverRoleKey: "SUPER_ADMIN", secondApproverRoleKey: null, requiresReauth: true },
  { actionKey: "CHANGE_SECURITY_POLICY", name: "Change security policy", description: "Dual approval: Data Protection and Security Officer plus Super Admin.", approverRoleKey: "DATA_PROTECTION_OFFICER", secondApproverRoleKey: "SUPER_ADMIN", requiresReauth: true },
  { actionKey: "EXPORT_SENSITIVE_DATA", name: "Export sensitive data", description: "An authorised data officer approves any sensitive export.", approverRoleKey: "DATA_PROTECTION_OFFICER", secondApproverRoleKey: null, requiresReauth: true },
  { actionKey: "CHANGE_CLINICAL_TEMPLATES", name: "Change global clinical templates", description: "Clinical governance approval is required for global template changes.", approverRoleKey: "CLINICAL_GOVERNANCE", secondApproverRoleKey: null, requiresReauth: true },
  { actionKey: "DELETE_ADMIN_RECORDS", name: "Delete administrative records", description: "An authorised approver decides; the deletion is audited.", approverRoleKey: "SUPER_ADMIN", secondApproverRoleKey: null, requiresReauth: true },
];
