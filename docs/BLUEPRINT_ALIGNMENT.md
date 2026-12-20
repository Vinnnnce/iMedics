# Medic1905: alignment with Project Blueprint v1.0

Source of truth for the target state: *Medic1905 Project Blueprint v1.0* (28 November 2026).
This document records, requirement by requirement, what the code does today, the evidence, and what is left.
It is the input for Blueprint v2.

**Status vocabulary.** *Built*: implemented in code with automated tests. *Partial*: some of the requirement exists, the gap is named. *Not built*: no implementation. *Operational*: the code is ready but production switch-on needs an infrastructure or governance step.

## How this was verified

- TypeScript typecheck: clean. ESLint (`eslint .`): clean. Production build (`next build`, Turbopack): passes (409 pages).
- Unit suite: 187 files, 1,497 tests passing.
- Integration suites (real PostgreSQL 16, migrations applied from empty): all passing, including cross-tenant access by id (54), the authorization matrix over every `withAuth` route (11), row-level security under a non-superuser role (14), billing (14), duplicate review (8), caregiver access (11), representative file access (7), representative record detail (7), pharmacy dispensing (19), document verification (4), RLS coverage (4) and investigations, organization, analytics, subscriptions and payments.
- Not run in this environment: browser end-to-end tests, load tests, accessibility audit. New screens are covered by server-render tests, typecheck and the production build, not a real browser. The build was run with Google Fonts stubbed (no network here); run it in CI as normal.

## Functional requirements

| ID | Priority | Status | Evidence and open items |
|---|---|---|---|
| FR-001 One verified patient identity, one central case file | Must | Partial | Global `Patient`, case-file workspace, identity-verified flag, conservative duplicate scoring at registration, and a governed duplicate review (`patient_duplicate_reviews`, final decisions, survivor recorded). **Open, deliberately:** physical merge of clinical records and cross-facility matching. A safe merge needs a privileged executor (row-level security hides other facilities' rows from a facility-scoped merge, and signed records are immutable) plus clinical-safety sign-off, so it is v2 requirement FR-401 rather than a rushed build. |
| FR-002 Separate experiences, server-enforced permissions | Must | Built / Operational | `withAuth` on every API route with a reviewed-route inventory test; authorization matrix over every route and role; cross-tenant tests; guard that platform ADMIN cannot reach clinical records unscoped (`platform-clinical-access.test.ts`). RLS is proven but **operational**: needs the restricted database role and `FACILITY_RLS_CONTEXT=on` (see below). |
| FR-003 Patient login opens the case file, released content only | Must | Built | `/patient`, `/dashboard` and the patient home resolve to `/patient/case-file`; case-file queries only released items. |
| FR-004 Encounters, notes, diagnoses, care plans, prescriptions, referrals | Must | Built | HIS encounters, consultations, e-prescribing, facility referrals. |
| FR-005 / FR-006 Choose receiving laboratory / diagnostic centre | Must | Built | Order items route to a facility and department; partner providers. |
| FR-007 Order lifecycle requested to closed | Must | Built | 25 workflow states mapped to the blueprint stages in `lib/investigations/lifecycle.ts` (tested); patient Orders page shows plain-language progress. |
| FR-008 Validate, sign, release, amend results | Must | Built | Verification by a different person, signing, release, versioned amendments; signed results immutable by database trigger. |
| FR-009 Departments and nested subdepartments | Must | Built | `FacilityDepartment.parentId` tree with heads. |
| FR-010 Wards, rooms, beds, allocation | Must | Built | Wards, beds, bed events, census. |
| FR-011 Nurse assignment, shifts, handover, workload | Must | Built | Nurse shifts and assignments, staffing policy, handover, tasks. |
| FR-012 Staff, credentials, roles, services, locations | Must | Built | Facility staff and roles, credentials, services, branches. |
| FR-013 Patients and representatives access permitted records | Must | Built | Patient access built; document sharing with expiry and revoke. Authorised representatives: the patient invites by email, chooses sections (a subset of the 12 case-file folders and prescriptions) and a duration of 1 to 365 days; the invitee must accept from an account holding that address; access ends by itself at expiry and on revoke; a revoked grant is final; every step is in an append-only history and the audit trail. A representative sees only released records, through the same loader as the patient's own case file, and can open released documents as PDF, released scanned-clean images and reports, and lab results, consultations and prescriptions limited to the fields the patient themselves sees. Platform and clinical staff accounts cannot act as representatives. **Open:** no generic consent ledger for purposes other than caregiver access. |
| FR-014 Versioned templates, letterheads, sign-off, PDF | Must | Built | Template versions, letterheads, signatures, PDF. |
| FR-015 Critical results: acknowledgement, escalation, audit | Must | Built (duplicated) | Exists in both order pipelines; see ADR 0001. |
| FR-016 Platform administration | Must | Built | Super-admin console, plans, entitlements, subscriptions, support tools, audit. |
| FR-017 Facility dashboards, periodic statistics | Should | Built | Analytics module and snapshots. |
| FR-018 Analyser, DICOM/PACS, external provider adapters | Should | Partial | PACS endpoints, DICOM study models, provider connections. Laboratory equipment is tracked (`LabEquipment`). **Open:** no instrument-protocol adapter or result-import interface for analysers was found. |
| FR-019 AI assistance, clinician-supervised | Should | Built | Doctor approval gate, rule engine, audit, and now the governance gate below. |
| FR-020 Native mobile, simulation environment | Could | Not built | Simulation tables removed from the clinical schema; a future simulation environment must live in a separate database. |

Billing and revenue cycle (blueprint §4, Phase 5): **Built**. Database, API and screens: invoice list with outstanding total and filters, new-invoice form (patients already seen at the facility only), invoice detail with payments, refunds and void, and a printable receipt (the browser saves it as PDF). Cashiers can draft, issue and take payment; refunds and voiding an issued invoice need the finance permission. **Open:** server-generated PDFs with letterhead, insurance claims, charge capture from encounters and orders (lines already carry `sourceType` and `sourceId`), finance dashboards.

Pharmacy dispensing (blueprint §4 medication management, §8.3): **Built**. A patient sends an active prescription to a verified pharmacy (that act is their consent; only that pharmacy sees that prescription). The pharmacist checks it against the patient's recorded allergies, the facility's interaction rules and the patient's other active medicines, and must acknowledge any alert with a reason. Dispensing draws stock first-expiry-first-out through the existing ledger, skipping expired, quarantined and recalled batches; short stock is refused unless a partial fill is confirmed; a substitute needs a reason; controlled medicines need a second, different, authorised pharmacist and write the controlled-substance register; counselling and the patient's acknowledgement complete the handover. Each dispense is append-only and records the batches used. Screens: `/lab/pharmacy/dispensing` (pharmacy) and a "Pharmacy" section on `/patient/prescriptions`. **Open:** refills, delivery, and insurance claims for dispensed items.

Patient-supplied documents (blueprint §5): **Built**. A file a patient uploads is labelled "patient-supplied, not yet verified" for patient and clinician until an assigned doctor marks it verified; verification is attributed and final (database trigger); files added by clinicians or facilities are verified by definition.

Access review and permission simulator (blueprint §3): **Built**. `/lab/access-review` lists everyone with access, what they can do, and flags that deserve a second look (no sign-in for 90 days, never signed in, time-limited access ended or ending, custom overrides, finance/staff/audit/dispensing permissions, expired invitations); the simulator answers "can this person do this?" with the same logic the system enforces, and says why.

## Non-functional requirements

| Area | Status |
|---|---|
| Security: least privilege, default deny | Built: route inventory and matrix tests, ADMIN guard. |
| Security: tenant isolation at the database | Operational: policies on 63 facility tables, tested under a restricted role. `rls-coverage.int.test.ts` fails if any table with a facility id has neither RLS nor a stated reason to be open. |
| Security: MFA for privileged roles | Admin accounts require fresh MFA; other account types may opt in. |
| Audit of sensitive reads and writes | Built: `audit_logs` is append-only by trigger; `audit-coverage.test.ts` requires every single-record clinical read to audit or be exempted with a reason. |
| Uploads: validation and malware scanning | Built, Operational: signature and checksum validation; every file is quarantined until a scanner reports `CLEAN`; `MALWARE_SCAN_URL` enables the scanner; `scripts/rescan-media.mts` scans files stored earlier. |
| Backup and recovery | Built: `scripts/restore-drill.sh` restores into an isolated `*_restore_test` database and checks row counts, triggers, policies and constraints against RPO 60 min and RTO 240 min targets. Schedule it and keep the output. |
| AI governance | Built: see below. |
| Availability 99.5%, API p95 under 500 ms | Not measured here; needs production-like load testing. |
| Accessibility WCAG 2.2 AA | Not assessed. |
| Interoperability: FHIR | Partial: patient, document and imaging-study exports. No inbound FHIR, no published profiles. |

## Switching things on (runbook)

**Row-level security.** Create a non-superuser, non-`BYPASSRLS` runtime role; point the application's `DATABASE_URL` at it and keep the owner connection for migrations (`DIRECT_URL`). Set `FACILITY_RLS_CONTEXT=on` on staging first and exercise every screen: server-rendered pages that read another facility's rows will fail with `42501` and must be fixed before production. See `docs/ROW_LEVEL_SECURITY.md`.

**AI governance.** AI is **off by default**. A Super Admin saves the platform setting `ai.governance`:
`{"enabled": true, "features": {"PHARMACY_REVIEW": false}, "disabledFacilities": ["<facility id>"], "disabledModels": ["<model>"]}`.
A missing, malformed or unreadable policy means off. Switching off always wins over switching on. Every call passes through `completeJson`, which requires a feature name, so no call can skip the check. Before enabling, complete the contract, lawful-basis and cross-border review for the AI provider (decisions D7 and D9). Only age in years, not the date of birth, is sent for laboratory analysis.

**MFA.** In Clerk's **User & authentication > Multi-factor** settings, enable the desired MFA methods but turn off **Require multi-factor authentication**, which otherwise applies to every account. Admin API access requires a fresh second factor regardless of settings; other accounts can enable MFA voluntarily in account security. Existing `security.mfaPolicy` values are no longer enforced and cannot be changed; the legacy `security.mfaRequiredForAdmins` setting also does not control enforcement.

**Platform roles and clinical content.** Platform ADMIN has no routine access to patient records. Routes that once let ADMIN read or change cases and medication reminders were closed. Emergency access must go through the audited break-glass mechanism.

**Dispensing.** Pharmacies see requests at `/lab/pharmacy/dispensing`; patients send prescriptions from `/patient/prescriptions`. Refunds of stock are not a feature: a dispense is permanent, and mistakes are corrected by a new, attributable stock movement. Controlled medicines require a second pharmacist with the `REVIEW_MEDICATIONS` permission at that pharmacy.

**Billing.** Screens at `/lab/billing` (list), `/lab/billing/new`, `/lab/billing/[id]` and a printable receipt; API under `/api/facility/his/billing/`. Taking payments and drafting or issuing invoices need `TAKE_PAYMENTS`; refunds and voiding an issued invoice need `MANAGE_PAYOUTS`; the reconciliation report needs `VIEW_REVENUE`. Send an `Idempotency-Key` header on payments and refunds so a retry cannot collect twice. Money is stored as naira with two decimals and handled in integer kobo.

**Authorised representatives.** Patients manage sharing at `/patient/caregivers`; invitees answer at `/patient/caregiving`. API: `/api/patient/caregivers` (list, invite), `/api/patient/caregivers/[id]/revoke`, `/api/caregiver/invitations`, `/api/caregiver/invitations/[id]` (accept or decline), `/api/caregiver/patients`, `/api/caregiver/patients/[patientId]/case-file`. Representatives open files through `/api/caregiver/patients/[patientId]/documents/[id]/pdf` and `/api/caregiver/patients/[patientId]/media/[id]`. Representatives are reached only through these routes; no existing patient route was widened. A missing, expired or revoked grant always answers "not found", so a response never confirms that a patient exists.

**Duplicate review.** `GET /api/facility/his/patients/duplicates` lists pairs staff acknowledged at registration; `POST .../[id]` records `NOT_DUPLICATE` or `CONFIRMED_DUPLICATE` with the surviving record and a reason. A decision is final. The person who flagged a pair cannot decide it unless they administer the facility. No clinical record is changed.

**Restore drill.** `DATABASE_URL=... RESTORE_DATABASE_URL=.../name_restore_test bash scripts/restore-drill.sh`. Exit status is non-zero on any failed check.

**Simulation tables.** `scripts/optional-drop-sim-tables.sql` drops the removed `sim_*` tables from any database that still has them. Back up first.

## Decisions required (blueprint section 16)

| ID | State |
|---|---|
| D1 pilot cohort, D2 clinical governance owners | Open: need named people. |
| D3 patient identity strategy | Partly implemented (global identity, governed duplicate review); merge execution awaits clinical-safety sign-off. |
| D4 consent and data sharing model | Partly implemented: caregiver grants with scope, expiry, revocation and history. A country-reviewed consent and lawful-basis model for treatment, research and AI is still open. |
| D5 stack and architecture | Resolved by audit: keep the current stack. |
| D6 interoperability scope | Open: choose first analyser, PACS and FHIR profiles from pilot needs. |
| D7 AI policy | Mechanism built; policy content and provider approval open. |
| D8 commercial model | Open: cost-to-serve research. Entitlement engine exists. |
| D9 data residency | Open: legal review; AI provider location is part of it. |
| D10 release scope | Open. |

## Candidates for Blueprint v2

1. Insurance claims, charge capture from encounters, orders and pharmacy, server-generated invoice and receipt PDFs, and finance dashboards.
2. A general consent ledger (purpose, scope, version, expiry) for treatment, research and AI processing; representative access to lab results, consultations and prescriptions beyond summary rows.
3. Physical patient-record merge with an impact report, under clinical-safety sign-off.
4. Execute ADR 0001: one order-to-result pipeline.
5. Laboratory analyser adapters; FHIR inbound, published profiles and conformance tests.
6. Admin screens for AI governance and MFA policy; MFA enrolment campaign.
7. Load test against p95 and availability targets; WCAG 2.2 AA audit; offline-tolerant drafts.
8. Separate simulation environment on its own database with synthetic data.
9. Define the metric registry's case-mix context for clinician and department comparisons (blueprint section 7).
