#!/usr/bin/env bash
# Restore drill (blueprint §11, §14): proves a backup can actually be restored, and records the evidence.
#
#   DATABASE_URL            source database (read only; DIRECT_URL is used when set)
#   RESTORE_DATABASE_URL    an existing, EMPTY-able isolated database whose name ends in _restore_test.
#                           Its public schema is dropped and rebuilt, so the name is checked before anything runs.
#   BACKUP_FILE             optional: restore this pg_dump custom-format file instead of taking a fresh dump
#   RPO_TARGET_MINUTES      default 60   (maximum acceptable age of the backup)
#   RTO_TARGET_MINUTES      default 240  (maximum acceptable time to restore)
#
# Exit status is non-zero if any check fails, so it can gate a release or run on a schedule.
set -euo pipefail
umask 077
: "${DATABASE_URL:?Provide the source database connection through the secure environment}"
: "${RESTORE_DATABASE_URL:?Provide an isolated *_restore_test database}"
SRC="${DIRECT_URL:-$DATABASE_URL}"
DST="$RESTORE_DATABASE_URL"
RPO_TARGET_MINUTES="${RPO_TARGET_MINUTES:-60}"
RTO_TARGET_MINUTES="${RTO_TARGET_MINUTES:-240}"

dbname() { local p="${1#*://}"; p="${p#*/}"; echo "${p%%\?*}"; }
if [[ "$(dbname "$DST")" != *_restore_test ]]; then echo "Refusing: the restore target must be named *_restore_test" >&2; exit 2; fi
if [[ "$DST" == "$SRC" || "$DST" == "$DATABASE_URL" ]]; then echo "Refusing: the restore target is the source database" >&2; exit 2; fi

# Tables whose counts are compared. Append-heavy clinical and financial records: a restore that loses
# any of them has failed. (A table that does not exist yet is skipped, not failed.)
TABLES=(users patients encounters clinical_documents investigation_orders investigation_results audit_logs
        facility_invoices facility_invoice_payments facility_invoice_refunds facility_ledger_entries patient_duplicate_reviews
        caregiver_grants caregiver_grant_events)

count() { psql "$1" -tA -v ON_ERROR_STOP=1 -c "SELECT CASE WHEN to_regclass('public.$2') IS NULL THEN -1 ELSE (SELECT count(*) FROM public.\"$2\") END"; }

declare -A before after
for t in "${TABLES[@]}"; do before[$t]="$(count "$SRC" "$t")"; done

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
if [[ -n "${BACKUP_FILE:-}" ]]; then
  dump="$BACKUP_FILE"; taken="$(date -u -r "$dump" +%s)"
else
  dump="$work/drill.dump"; taken="$(date -u +%s)"
  pg_dump --dbname="$SRC" --format=custom --no-owner --no-acl --file="$dump"
fi
pg_restore --list "$dump" >/dev/null
for t in "${TABLES[@]}"; do after[$t]="$(count "$SRC" "$t")"; done

start="$(date -u +%s)"
psql "$DST" -v ON_ERROR_STOP=1 -q -c 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'
pg_restore --dbname="$DST" --no-owner --no-acl --exit-on-error "$dump"
restore_seconds=$(( $(date -u +%s) - start ))
age_minutes=$(( ( $(date -u +%s) - taken ) / 60 ))

fail=0
echo "table | source before | source after | restored | result"
for t in "${TABLES[@]}"; do
  got="$(count "$DST" "$t")"
  lo=${before[$t]}; hi=${after[$t]}; (( lo > hi )) && { lo=${after[$t]}; hi=${before[$t]}; }
  if (( lo == -1 && got == -1 )); then res="skipped (table absent)"
  elif (( got >= lo && got <= hi )); then res="ok"
  else res="MISMATCH"; fail=1; fi
  echo "$t | ${before[$t]} | ${after[$t]} | $got | $res"
done

# Integrity controls must survive a restore: append-only triggers, row-level security policies, constraints.
triggers="$(psql "$DST" -tA -c "SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal")"
policies="$(psql "$DST" -tA -c "SELECT count(*) FROM pg_policies WHERE schemaname='public'")"
checks="$(psql "$DST" -tA -c "SELECT count(*) FROM pg_constraint WHERE contype='c' AND connamespace='public'::regnamespace")"
src_triggers="$(psql "$SRC" -tA -c "SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal")"
src_policies="$(psql "$SRC" -tA -c "SELECT count(*) FROM pg_policies WHERE schemaname='public'")"
src_checks="$(psql "$SRC" -tA -c "SELECT count(*) FROM pg_constraint WHERE contype='c' AND connamespace='public'::regnamespace")"
echo "triggers restored/source: $triggers/$src_triggers  policies: $policies/$src_policies  check constraints: $checks/$src_checks"
[[ "$triggers" == "$src_triggers" && "$policies" == "$src_policies" && "$checks" == "$src_checks" ]] || { echo "Integrity controls differ after restore"; fail=1; }

echo "backup age: ${age_minutes} min (RPO target ${RPO_TARGET_MINUTES}) | restore time: ${restore_seconds}s (RTO target ${RTO_TARGET_MINUTES} min)"
(( age_minutes <= RPO_TARGET_MINUTES )) || { echo "RPO target missed"; fail=1; }
(( restore_seconds <= RTO_TARGET_MINUTES * 60 )) || { echo "RTO target missed"; fail=1; }
(( fail == 0 )) && echo "RESTORE DRILL PASSED" || { echo "RESTORE DRILL FAILED"; exit 1; }
