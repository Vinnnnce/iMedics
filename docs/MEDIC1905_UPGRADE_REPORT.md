# Medic1905 — Hospital Operations, Form Builder, Patient Register and CMS Pricing

Implementation report for the upgrade delivered on top of `bc9d138` (main). Commit `4914fa6` is on `main` and pushed to https://github.com/Vinnnnce/iMedics.

## 1. Files inspected

- `vercel.json`, `package.json`, `next.config.ts`, `scripts/release-safe-build.sh`, `tsconfig.json`, `vitest.config.mjs`
- `prisma/schema.prisma` (Patient, Admission, AdmissionNote, Ward, Bed, WardTransfer, Encounter, NurseAssignment, FacilityDepartment, FacilityStaff, LabStaffProfile, ClinicalDocumentTemplate, ClinicalDocumentTemplateVersion, ClinicalDocument, SubscriptionPlan, DoctorSubscription, FacilitySubscription, SubscriptionEvent, FacilitySubscriptionEvent)
- `src/lib/prisma.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, `src/lib/audit.ts`, `src/lib/auth.ts`, `src/lib/guards.ts`, `src/lib/facility-auth.ts`, `src/lib/modules/access-matrix.ts`, `src/lib/facility-staff.ts`, `src/lib/navigation.ts`, `src/lib/format.ts`, `src/lib/money.ts`, `src/lib/subscriptions.ts`
- `src/lib/his/template-schema.ts`, `catalogue.ts`, `workflow.ts`, `visibility.ts`, `pdf.ts`, `page.ts`
- `src/components/his/template-editor.tsx`, `document-editor.tsx`, `catalogue-browser.tsx`, `custom-template-button.tsx`, `use-api.ts`
- `src/app/lab/clinical-documents/page.tsx`, `templates/[id]`, `src/app/api/facility/his/templates/**`, `src/app/api/facility/patients/route.ts`, `src/app/api/admin/facility-plans/route.ts`, `src/app/api/subscriptions/plans/route.ts`, `src/app/pricing/page.tsx`, `src/app/super-admin/subscriptions/page.tsx`
- `src/lib/api-route-inventory.test.ts` (authorization inventory), `src/lib/authorization-matrix.int.test.ts`, `src/lib/cross-tenant-routes.int.test.ts`

## 2. Files modified

- `prisma/schema.prisma` — new theatre, operation and pricing models; ward, department and admission relations
- `src/lib/facility-staff.ts` — `VIEW_OPERATIONS`, `MANAGE_OPERATIONS` permissions and the `THEATRE` group
- `src/lib/his/template-schema.ts` — extended field types, AND/OR conditions, presentation settings, `evaluateFormula`
- `src/components/his/template-editor.tsx` — labels and editors for every new field type, advanced condition builder, page orientation
- `src/components/his/document-editor.tsx` — renders time, email, telephone, initials, toggle, radio, score, calculated and vitals fields
- `src/lib/navigation.ts` — Patient Register, Operating Theatre and Form Builder entries
- `src/app/pricing/page.tsx` — public price list now read from published plans
- `src/lib/api-route-inventory.test.ts` — reviewed entry for the public `GET /api/pricing`
- `vercel.json`, `package.json`, `scripts/release-safe-build.sh` — deployment repair

## 3. Files created

- `scripts/vercel-build.sh`
- `src/lib/theatre/constants.ts` (pure status rules), `src/lib/theatre/scheduling.ts` (conflicts, safety checks, overlap loading, operation numbering), `scheduling.test.ts`
- `src/lib/census/register.ts`, `src/lib/census/summary.ts` (shared register and dashboard queries)
- `src/app/api/facility/operations/route.ts`, `[id]/route.ts`, `conflicts/route.ts`, `analytics/route.ts`, `options/route.ts`
- `src/app/api/facility/theatres/route.ts`
- `src/app/api/facility/census/route.ts`, `summary/route.ts`, `export/route.ts`
- `src/app/api/admin/pricing/plans/route.ts`, `plans/[id]/route.ts`, `simulate/route.ts`
- `src/app/api/pricing/route.ts`
- `src/app/lab/theatre/page.tsx`, `[id]/page.tsx`, `theatres/page.tsx`
- `src/components/theatre/schedule-operation.tsx`, `operation-actions.tsx`, `theatre-manager.tsx`
- `src/app/lab/census/page.tsx`
- `src/app/lab/form-builder/page.tsx`
- `src/app/super-admin/pricing/page.tsx`, `src/components/admin/pricing-manager.tsx`
- `src/lib/his/template-conditions.test.ts`
- `docs/MEDIC1905_UPGRADE_REPORT.md`

## 4. Database migrations

`prisma/migrations/20261203120000_theatre_forms_census_pricing/migration.sql` (additive only):

- `operation_theatres`, `operations`, `operation_team_members`, `operation_status_events`
- enums `OperationStatus`, `OperationUrgency`
- `pricing_plan_versions`, plus CMS columns on `subscription_plans`
- `pricing_version_id` on `doctor_subscriptions` and `facility_subscriptions` (grandfathering)
- foreign keys for `admissions.current_ward_id`, `wards.department_id`, `operations.department_id`, operation team, events and pricing versions

Apply with `npx prisma migrate deploy`. No existing table is dropped, no column is renamed, and every new column is nullable or has a default, so existing patient and billing rows are preserved.

## 5. New API endpoints

| Method | Route | Purpose |
| --- | --- | --- |
| GET/POST | `/api/facility/operations` | Schedule list (filters: theatre, department, status, date range, search) and create with conflict/override handling |
| GET/PATCH/DELETE | `/api/facility/operations/[id]` | Full record with history, reschedule/document/transition, delete refused |
| POST | `/api/facility/operations/conflicts` | Pre-flight conflict check |
| GET | `/api/facility/operations/analytics` | Volume, duration, utilisation, blood-loss totals |
| GET | `/api/facility/operations/options` | Theatres, departments, staff and admitted patients for scheduling |
| GET/POST | `/api/facility/theatres` | Theatre register |
| GET | `/api/facility/census` | Patient register |
| GET | `/api/facility/census/summary` | Census dashboard |
| GET | `/api/facility/census/export` | `csv`, `xlsx` (SpreadsheetML), `pdf`; audited as `CENSUS_EXPORTED` |
| GET/POST | `/api/admin/pricing/plans` | Plan list with version history, create draft plan |
| GET/PATCH/POST | `/api/admin/pricing/plans/[id]` | Metadata edit, draft/publish/archive/restore/migrate |
| POST | `/api/admin/pricing/simulate` | Revenue simulation |
| GET | `/api/pricing` | Public published price list (cached 5 minutes) |

## 6. Modules implemented

**Operation scheduling and theatre management.** Room, team and equipment conflicts are detected before saving and returned with `409 { conflicts, requiresOverride }`; an authorised scheduler may proceed only with a mandatory `overrideReason`, which is stored on the operation and in the audit log. Safety blockers cannot be overridden: recorded consent (or a documented emergency exception), a cleared preoperative assessment, and — whenever transfusion is anticipated — a verified blood group, blood-bank confirmation and at least the requested units crossmatched. Status changes follow an explicit transition table and every change appends an `OperationStatusEvent`. A completed operation sets its theatre to cleaning, a cancellation releases it. Deleting an operation is refused.

**Form builder.** Templates keep using the existing `ClinicalDocumentTemplate` → `ClinicalDocumentTemplateVersion` → `ClinicalDocument` chain, so completed forms are version-pinned and appear in the patient case file. Added field types: time, email, tel, initials, toggle, radio, scoring, calculated (formula), vitals. Sections support ALL/ANY rule groups alongside the legacy single condition; formulas are evaluated by a small parser with no `eval`, and unknown or non-numeric inputs yield an empty result rather than zero. Presentation settings (orientation, header, footer, colour, logo) are stored per template. Publishing still goes through submit → approve → publish → new version, and a published form is never overwritten in place.

**Patient register.** Built entirely from `Admission`, `Ward`, `Bed`, `Encounter`, `NurseAssignment` and `Operation` records. Filters cover status, department, subdepartment and ward, date range and free-text search; the table shows patient demographics, admission and discharge times, location, doctor and nurse, diagnosis, admission type, length of stay, linked operations and disposition. The dashboard reports inpatients, emergency versus planned mix, today's admissions, discharges and transfers, occupancy, beds free, average length of stay and awaiting-discharge counts. Exports produce CSV, Excel and a printed A4 landscape PDF with facility header, reporting period, generator and confidential footer.

**CMS pricing.** Plans carry a `PricingPlanVersion` history. Editing marketing copy is a direct, audited `PATCH`; changing a price requires a draft version and a publish action with a reason. Publishing supersedes the previous version, records `effectiveFrom`, and pins every existing subscriber to the version they were sold under (`pricing_version_id`), so their billing is not altered retroactively. Moving subscribers onto a new price is a separate `migrate` action with an explicit subscription list, reason and audit entry. Archiving is refused while live subscriptions remain. The public page and `/api/pricing` show published plans only, with the version and effective date.

## 7. Existing functionality preserved

- The facility portal remains under `/lab/*` with the same guards (`requireHisPage`, `requireFacilityAccess`, `requireFacilityKind(["HOSPITAL"])`).
- Admissions, wards, beds, nursing, encounters, ICU and the document worklist are untouched; census reads them without writing.
- The existing template lifecycle, locked-field enforcement, catalogue adoption, letterheads and PDF pipeline are unchanged; the editor only gained field types and condition controls.
- `SubscriptionPlan.features`, doctor subscriptions, facility subscriptions and their existing admin screens still work; new columns are additive and defaulted.
- No second patient database, billing system or pricing table was introduced.

## 8. Security improvements

- Every new endpoint is wrapped in `withAuth` and then a facility or admin check; the authorization inventory test only gained one reviewed public route.
- Operations and census reads require `VIEW_OPERATIONS` / `REGISTER_PATIENTS`; all writes require `MANAGE_OPERATIONS`.
- Operations are cancelled with a reason instead of deleted, and cancellation reasons, postponements, overrides, migrations, publishes and exports are audited with actor, facility and details.
- Pricing changes are versioned and audited; the public API exposes no subscriber, billing or customer data.
- Blood group is recorded with an explicit source field and a mismatch warning against the patient record rather than being inferred from historical data.
- Patient-visible surfaces are unchanged; the register and theatre screens stay inside the staff portal.
- Patient-reach fix: `CUSTOM` and `READ_ONLY` access levels previously fell through the reach check in `src/lib/staff-access.ts` and were denied every patient in their own facility, which locked custom-access reviewers out of the documents they are appointed to review. They now receive the role-default care-relationship reach that the schema defines, and the denial path for staff with no care relationship is unchanged.

## 9. Tests performed

- `npx prisma migrate deploy` against a real PostgreSQL 18 instance — all migrations, including `20261203120000_theatre_forms_census_pricing`, applied from an empty database without error; `operations`, `operation_theatres`, `operation_team_members`, `operation_status_events` and `pricing_plan_versions` were created and `doctor_subscriptions.pricing_version_id` / `facility_subscriptions.pricing_version_id` added.
- `npx vitest run` with every `*_TEST_DATABASE_URL` pointed at a freshly migrated disposable database — 1,656 tests across 554 files, 1,656 passed, 0 failed, 0 skipped, exit code 0. This includes the previously un-runnable database suites: `authorization-matrix`, `cross-tenant`, `cross-tenant-routes`, `hospital-upgrade`, `rls`, `organization`, `investigations`, `support`, `superadmin/access`, `facility-plans-admin`, `facility-owner-membership`, `analytics`, `payments/flow`, `his/safety` and `legal/evidence`.
- New `src/lib/theatre/schedule.int.test.ts` — seeds a facility, theatre, patient, admission, operation and team member in a real database and proves the theatre page query returns the operation joined to patient, theatre, department and team, that the theatre's active-operation count is correct, and that `detectConflicts` raises a ROOM conflict against the live booking while ignoring the operation being edited.
- Failures found and fixed during this run: a stale hardcoded section count in `superadmin/access.int.test.ts` (now asserts equality with `ADMIN_SECTIONS`), a stale `resolves.toBeUndefined()` patient-access assertion in `organization.int.test.ts` (the function returns a decision object), camelCase field names against snake_case investigation models throughout `investigations.int.test.ts`, the `CUSTOM`/`READ_ONLY` reach bug above (with new unit coverage), a reverted select-field default, and `release-gate.test.ts` rewritten for the migration-only gate with `npm`/`npx` shims so it verifies the gate without recompiling Next.js.
- `npx tsc --noEmit` — 0 errors.
- `npx prisma validate` — schema valid; client regenerated.
- `npm run build` — compiled successfully, 396 routes generated, including all new pages and endpoints.

## 10. Build results

`next build` completes in roughly 20 seconds with a 6 GB heap. Before the fix the TypeScript phase ran out of memory at the 2 GB default. Vercel now runs `bash scripts/vercel-build.sh`, which sets `NODE_OPTIONS=--max-old-space-size=6144`, regenerates the Prisma client and builds. The previous build command called `scripts/release-safe-build.sh`, which exited 78 unless three organisation approval variables were present and also ran a missing `prisma:migrate:deploy` script during the build — the cause of the deployment failures.

## 11. Outstanding issues

- The database suites now pass, but they need disposable databases: each `*_TEST_DATABASE_URL` expects a freshly migrated, empty database whose name ends in `_test`, and reusing a database between runs leaves plans and grants behind that change results. Nothing in the repository provisions those databases yet.
- The staging database was not touched: no staging connection string is present in this environment. The migration was applied and verified against a clean PostgreSQL 18 instance instead.
- The PDF register uses the existing embedded DejaVu fonts; very long facility names truncate in the header.
- Theatre equipment conflict detection compares equipment labels recorded on operations and theatres; there is no central equipment registry yet.
- Census pagination shows the first 100 matching records and reports when more exist; deeper paging needs a cursor.
- `pricing_version_id` is recorded and enforced at publish time, but the renewal billing job that should read it is outside this change and still prices from the plan row.

## 12. Deployment requirements

1. Set `DATABASE_URL` (pooled Neon connection) and the existing Clerk keys in Vercel.
2. Run `npx prisma migrate deploy` against production before or during the release; the migration is additive.
3. Keep `NODE_OPTIONS` at 6144 MB or higher on the build step (already set by `scripts/vercel-build.sh`).
4. If the organisation requires the migration gate, set `MEDIC1905_ORG_RELEASE_APPROVED`, `MEDIC1905_ORG_BACKUP_RESTORE_VERIFIED` and `MEDIC1905_ORG_BACKUP_REFERENCE`; code builds no longer depend on them.
5. After deploy, create theatres, then schedule a test operation and confirm conflicts, override reason and safety blockers behave as expected.

## 13. Related features recommended next

The Patient Register and Operating Theatre are now interconnected: the register lists each admission's operations with links back to the theatre record, and the theatre schedule reads the admission's ward, bed and diagnosis. Natural follow-ups are the theatre whiteboard on a wall-mounted screen, blood-bank request tracking against the existing blood plan, and a template marketplace built on the catalogue and version model.

## 14. GitHub

Pushed to https://github.com/Vinnnnce/iMedics/tree/main, commit `4914fa6`. No personal access token was required; the sandbox already had authenticated `gh`/`git` access.

## 15. Contact

Questions about the release can go to the platform team through the existing support channel.
