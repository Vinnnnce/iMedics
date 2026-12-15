# ADR 0001: One order-to-result pipeline

Status: **Proposed**, awaiting clinical-governance and product approval (blueprint decisions D2, D5).
Blueprint references: §1 ("an order is not complete merely because a document was uploaded"), §6 (order lifecycle), §16 (legacy data migration risk), §18 (record integrity: no signed record discarded or overwritten).

## Context

Two laboratory ordering pipelines run side by side.

| | Legacy | Investigations platform |
|---|---|---|
| Tables | `lab_orders`, `lab_order_items`, `lab_results`, `critical_result_alerts` | `investigation_orders`, `investigation_order_items`, `investigation_results` (versioned), `investigation_observations`, `investigation_critical_alerts`, `investigation_alert_events`, specimens, media, status history |
| Workflow | few states, result upload | 25 item states, specimen lifecycle, verification by a different person, signing, release, amendments |
| Integrity | application rules | database triggers: signed results immutable, history append-only |
| Critical results | `lib/modules/critical-alert-escalation.ts` | alert and event tables with acknowledgement and escalation |
| Reach | about 40 source files, including patient results and case-file pages, FHIR export, AI lab analysis, analytics, super-admin and facility pages | doctor and facility order and worklist screens, released reports in the case file |

Consequences today: a patient's results can come from either path, critical-result handling exists twice, and the case file and analytics must merge both. The blueprint wants one traceable loop.

## Decision (proposed)

`investigation_*` is the canonical pipeline. The legacy tables become read-only, then are retired, through a staged strangler migration. Nothing is deleted until reconciliation passes and retention review signs off.

1. **Freeze writes.** Doctor order entry already uses the new pipeline (see `docs/investigations.md`). Disable the legacy create/update API routes (`/api/lab-orders*`, `/api/facility/lab-orders*`, manual uploads under `/api/labs/*`) behind a feature flag, then remove them.
2. **Unify reads.** Introduce one result-feed query used by the case file, patient results, FHIR export, AI analysis and analytics. It reads `investigation_*` and, until backfill completes, the legacy tables, tagged by origin.
3. **Backfill.** Map each legacy order, item, result and alert to `investigation_*` rows with a `legacy_source_id` column. Original files and signed content are copied, never edited. Counts, checksums and per-patient result totals are reconciled before sign-off.
4. **One critical-result workflow.** Move escalation to the deterministic investigation alert workflow; retire `critical-alert-escalation.ts` after the legacy alert queue is empty.
5. **Retire.** Legacy tables stay read-only for the retention period, then are archived.

## Acceptance gates

- Reconciliation report: 100% of legacy orders and results present in the new pipeline, with matching checksums on stored files.
- No critical alert is open in the legacy queue.
- Patient, doctor and facility screens show identical results before and after cutover on a sampled set, signed off by the clinical lead.
- Rollback plan rehearsed: legacy tables remain intact and readable until the retention review.

## Why this is not done yet

It moves clinical records, so it needs production data profiling, a named clinical owner and a rehearsed rollback. Doing it unreviewed would break the blueprint's own rule that no signed record is discarded or overwritten.
