# Super Admin Control Centre (Medic1905)

The Super Admin Dashboard (`/super-admin`) is the central command centre for the whole Medic1905 platform. It provides global control **without automatically granting every administrator unrestricted access to patients' confidential medical records**: clinical-record access stays in the existing facility-level `ClinicalPrivilege` / `StaffPatientAccess` models, separately authorised, justified and audited.

## Access model

Console access is granted by exactly two paths, both requiring `user.role = ADMIN` and `status = ACTIVE`:

1. **SuperAdminGrant** — the platform owner path. Carries the full permission catalog, and every non-VIEW action additionally requires fresh multi-factor authentication (the Clerk `fva` session claim).

2. **Active AdminMembership** — a membership in an admin department, with zero or more `AdminRoleAssignment` records providing the actual permissions.

Administrator pages and requests subject to the platform MFA policy require a recent first factor (15 minutes) and second factor (10 minutes). Enabling MFA in the Clerk dashboard or configuring the setup task does not by itself verify a user's current session. Each administrator must enroll a second factor in **Account security** and use **Verify identity** when prompted, then retry the action. The button uses Clerk session reverification and does not relax the server-side MFA check. If Clerk cannot verify a second factor, sign out and back in with MFA and check the Clerk instance's available factors. Other account types can enable MFA voluntarily; Clerk's global **Require multi-factor authentication** switch must be off to avoid requiring it for everyone.

**Bootstrap:** a fresh deployment has no grants and no memberships, and every grant-creating action already requires Super Admin access — so the first grant is bootstrapped automatically. When a user listed in the `ADMIN_EMAILS` environment variable (the same Clerk-verified list that bootstraps the global ADMIN role) first reaches the console, an audited `SUPER_ADMIN_GRANT_BOOTSTRAPPED` grant is created for them exactly once. An existing grant — active or revoked — is never recreated, so revoking the owner's grant always sticks; re-granting afterwards is a deliberate Super Admin action.

Everything is enforced server-side:

- Permission keys are `SECTION:VERB` strings (29 sections × up to 15 verbs: VIEW, CREATE, EDIT, DELETE, APPROVE, REJECT, SIGN, RELEASE, DOWNLOAD, PRINT, EXPORT, ASSIGN, CONFIGURE, MANAGE, AUDIT).
- `resolvePermissions()` merges role permissions with per-user `AdminPermissionOverride` rows; **DENY always wins**, and memberships/assignments expire on schedule (`startsAt`/`endsAt`, checked per request).
- Administrative permissions are checked separately from platform module policies. Module policies cover registered routes; disabling a module preserves read, download and print access while blocking covered write operations.
- Seniority is never implied by job title — permissions are explicitly assigned and audited. Roles never confer clinical privileges: a technical administrator cannot prescribe, approve lab results or sign clinical reports, because clinical actions are gated by the separate clinical privilege models.

## Control layers

| Layer | Sections |
|---|---|
| Master Governance | Overview Dashboard, Global User Management, Platform Settings, Module & Feature Control, Notifications |
| Team & Workforce Management | Admin Team Management, Roles & Permissions, Approval Workflows |
| Healthcare Network Management | Facility Management, Departments & Specialties, Doctor Management, Patient Account Management, Nursing, Laboratory, Radiology & Diagnostics, Pharmacy |
| Clinical & Content | Clinical Governance, Medical Documents & Templates, AI Management |
| Security & Operations | Security Centre, Audit Logs, Data Governance, Analytics & Reports, Integrations & API Management, Subscription & Billing, System Health |

## The internal team roles

Thirteen roles ship with the platform. They are separate from facility staff roles and none of them opens patient medical records. The database copy is what is enforced; a Super Admin can adjust it in Roles & Permissions.

| Role | Key | Main work |
|---|---|---|
| Super Admin | `SUPER_ADMIN` | Everything. Comes only from a `SuperAdminGrant`; the role by itself opens nothing |
| Admin | `PLATFORM_ADMIN` | Day-to-day administration. No roles, settings, modules, account suspension or money movement |
| Operations Manager | `OPERATIONS_MANAGER` | Support, providers, calls, reports |
| Verification Officer | `VERIFICATION_OFFICER` | Applications and identity documents |
| Customer Support Officer | `CUSTOMER_SUPPORT_OFFICER` | Tickets and basic account lookup |
| Finance Officer | `FINANCE_ADMIN` | Payments, refunds, payouts, commission, plans |
| Medical Director | `CLINICAL_GOVERNANCE` | Clinical standards, doctor oversight, reviews, profile reports |
| Data Protection and Security Officer | `DATA_PROTECTION_OFFICER` | Audit, incidents, data governance |
| Content and Marketing Officer | `CONTENT_MARKETING_OFFICER` | Website, news, notices, adverts |
| Technical Support Officer | `TECH_SUPPORT_OFFICER` | Technical tickets, system health, integrations |
| Quality Assurance Officer | `QA_OFFICER` | Read-only view of calls, reviews and service |
| Data Analyst | `ANALYTICS_ADMIN` | Read-only reports and analytics |
| Training and Onboarding Officer | `TRAINING_ADMIN` | Onboarding help |

**Adding someone:** a Super Admin gives the account administrator access (Users → the account), adds them in Admin Team Management, then assigns a role in Roles & Permissions. An administrator without both a membership and a role sees only a welcome page.

**Dashboards:** `/admin` is every staff member's home. `ROLE_DASHBOARDS` in `src/lib/admin/dashboards.ts` lists the panels each role sees, in order; the panels are in `src/components/admin/dashboard-panels.tsx`. Each panel names its permission, and someone without it never sees the panel. A custom role gets every panel its permissions open.

**Adding a page or API:** name its permission with `requireSectionPage` or `requireAdminPermission`. `admin-guard-inventory.test.ts` fails if one is missing, and `team-roles.int.test.ts` lists by hand which roles may use each route.

Only a Super Admin can create, edit or delete roles and permission overrides. Nobody else can assign a role to themselves.

## Privileged changes and dual approval

Module & Feature Control provides a global on/off switch for each registered resource. Turning a switch off publishes an audited, platform-wide read-only policy; turning it on only removes that switch's restriction. Other applicable policies and permissions still intersect. A change requires an active Super Administrator grant, fresh MFA, a reason and `APPLY POLICY` confirmation. Coordinate disruptive changes with clinical teams. Laboratory and pharmacy each use a shared service/module resource.

Advanced policies support account types, facility types and IDs, roles, countries, doctor subscription plans and UTC time windows. An effective scheduled revision temporarily replaces the previous revision of the same key; the most recent earlier applicable revision resumes outside its window. Impact previews count matching populations rather than all denied users. Shared laboratory/diagnostic investigation endpoints are subject to both module switches, so either can put shared workflows into read-only mode. Individual-user and department selectors are not supported. Route coverage is registered explicitly; unmapped, public, external and background workflows must not be assumed controlled. Video consultations are not currently available.

Assigning a privileged role (any role holding `*:MANAGE`, `SETTINGS:CONFIGURE`, `APPROVALS:APPROVE`/`APPROVALS:REJECT`) requires either a Super Admin actor or an approved `ASSIGN_PRIVILEGED_ROLE` approval request.

Approval workflows (`ApprovalWorkflow`, seeded with 8) support dual approval: `approverRoleKey` plus an optional `secondApproverRoleKey`. The requester can never decide their own request, and when two approvals are required they must come from two distinct people. Every privileged change is written to a hash-chained `ControlAuditEvent` (via the database trigger) and the regular `AuditLog`.

## Audit and privacy

- Every console write goes through `controlAudit()`: who, what, before/after, request id, IP and user agent, with tamper-evident hash chaining.
- The platform owner has no invisible route around patient privacy: SuperAdminGrant activity is audited like everything else, and clinical record access remains governed by the clinical privilege system.
- Subscriptions expiring never deletes clinical records; data governance tooling operates on copies, not destructive deletes.

## Code map

- `prisma/migrations/20261107000000_super_admin_control_centre/` — 13 new models + idempotent seeds.
- `src/lib/superadmin/permissions.ts` — section/verb catalog, `resolvePermissions`, default roles, departments, approval workflows.
- `src/lib/superadmin/access.ts` — `getAdminAccess`, `requireAdminPermission`, page guards, navigation visibility.
- `src/app/super-admin/**` — layout + 26 pages in the five control layers.
- `src/app/api/admin/{team,roles,approvals,security-incidents,specialties,settings}/route.ts` — server-enforced APIs.
- `src/lib/superadmin/{windows,policy-view,sections}.ts` — shared helpers and navigation config.
- Tests: `src/lib/superadmin/permissions.test.ts` (unit) and `src/lib/superadmin/access.int.test.ts` (acceptance tests from spec §22, run against a disposable `*_test` PostgreSQL via `SA_TEST_DATABASE_URL`).
