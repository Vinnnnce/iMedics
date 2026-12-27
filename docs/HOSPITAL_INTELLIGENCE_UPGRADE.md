# Advanced Hospital Intelligence upgrade

What was audited, what was built, how it is secured, and what is deliberately not claimed. Migrations:
`20261129120000_facility_membership_integrity` and `20261130090000_hospital_intelligence_upgrade` (both additive, idempotent where data is touched).

## Audit findings that shaped the work

| Area | Finding | Resolution |
|---|---|---|
| Staff access | Registration created a facility but never its OWNER membership; access relied on a lazy backfill that only some paths ran. Portal guard sent users with no membership to `/` silently. | Registration writes the OWNER row in the same transaction; migration repairs existing owners; precise denial codes with correlation ids; `/access/facility` recovery page; facility switcher. |
| Dark mode | The *dark* palette was the default `:root`; toggles in five places. | Single light theme; provider, toggles, `dark:` utilities and stored preference removed. |
| Pharmacy | Dispensing decremented stock with no balance guard, could use quarantined/recalled batches, and was race-prone; no ledger. | Append-only ledger, guarded atomic FEFO, DB `CHECK quantity >= 0`, ledger rows for receipts, PO receipts and dispenses. |
| Beds | State machine lacked blocked/out-of-service, no history, no suitability checks, race on occupy. | Shared state machine, `BedEvent` history (append-only), gender/age/isolation/capability checks with documented override, race-safe conflicts. |
| Departments | Cycle check existed; no depth limit, ordering or safe deactivation. | Configurable depth, `sortOrder`, archive, refusal while sub-departments or occupied beds exist, live roll-up tree. |
| Order routing | Any verified lab could be chosen. | Provider directory; managed routing enforced once a hospital maintains partners of that kind. |

## Modules

* **Beds, wards, structure** – `/lab/wards` (existing) plus `GET /api/facility/his/bed-board`, `beds/[id]/history`, `GET /api/facility/departments/tree`, page `/lab/hospital-structure`. Metrics are defined in the response (`summary.definitions`).
* **Nursing** – rosters (`nursing/shifts`), assignments, hospital-approved ward `staffing-policy`, live `nursing/board`, page `/lab/nursing-board`. **No staffing ratio is built in**; with no approved policy the board reports that ratio checks are off. Overlapping shifts are refused by an exclusion constraint.
* **Partners** – `partners`, `partners/[id]/connection` (invite, scopes, activate, suspend, revoke), `partner-invitations/redeem`, outbox worker `cron/provider-outbox`, page `/lab/partners`. Default sharing is nothing; data is routed only through `connectionAllows`.
* **Imaging** – DICOM Part-10 reader (`lib/imaging/dicom.ts`), upload by presigned URL, registration with patient-identity matching, original bytes stored unchanged with SHA-256, access log, expiring/revocable share links, DICOMweb QIDO search, FHIR `ImagingStudy`, viewer (`/lab/imaging`, `/imaging/shared/[token]`).
* **Pharmacy intelligence** – products, locations, guarded movements, ledger, explainable forecasting (EWMA + weekday, 80% range, confidence by history), expiry risk, anomaly detection, safe natural-language questions, human-approved recommendations, page `/lab/inventory-insights`.
* **ICU** – central ICU + sub-ICUs, admissions, care team (role/licence checked), structured observations, **governed alert rules** (draft → second-person approval; nothing seeded), alert lifecycle (acknowledge, snooze where allowed, escalate, resolve), equipment, command view `/lab/icu`.

## Security model

Every route is facility-scoped through `requireFacilityAccess`/`requireHisAccess`; ids belonging to another facility return 404. Ledgers (`inventory_transactions`, `bed_events`, `study_access_logs`) reject UPDATE/DELETE in the database. Partner webhook secrets are AES-GCM encrypted (`SECRETS_ENCRYPTION_KEY`); webhook and PACS URLs must be public https (SSRF guard). Share links store only a token hash. Public share routes are listed and justified in `api-route-inventory.test.ts`.

## Not claimed / limitations

* **Clinical thresholds** are never supplied. ICU rules, staffing ratios and reorder levels must be configured and approved by your own governance. Alerts and recommendations are decision support only.
* **Imaging**: the built-in viewer decodes *uncompressed* DICOM (8/16-bit monochrome). Compressed transfer syntaxes (JPEG, JPEG 2000, RLE…) are detected and reported with a link to the original, not displayed. No MPR/3D, ECG waveform viewer, or STOW-RS/WADO-RS write-back is included; DICOMweb is search (QIDO) only.
* **Pharmacy**: transfers move a whole batch between locations (no partial-batch splitting); barcode scanning and supplier-performance scoring are not implemented.
* **ICU / nursing UI**: the ICU page is a command and alert view; admission, observation, care-team and assignment entry are available through the API and are not yet forms. The nursing page is read-only.
* **Partner webhooks** need `SECRETS_ENCRYPTION_KEY` and a scheduler calling `/api/cron/provider-outbox`.
* Pre-existing, unrelated test failures (PDF rendering and one home-content test) are unchanged from the original upload.

## Tests

Unit tests cover each rule module; `src/lib/hospital-upgrade.int.test.ts` runs against a real disposable `*_test` PostgreSQL database specified by `HOSPITAL_UPGRADE_TEST_DATABASE_URL` (migration backfill, append-only ledgers, overlap exclusion, concurrent dispensing, ICU governance). Use a separate database from `HIS_TEST_DATABASE_URL`, because the acceptance suite refuses non-acceptance patient records.
