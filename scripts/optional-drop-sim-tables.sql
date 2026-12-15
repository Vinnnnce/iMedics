-- OPTIONAL, MANUAL, DESTRUCTIVE. Not part of the Prisma migration history.
-- The sim_* models were removed from prisma/schema.prisma (unreferenced by application code,
-- never created by a migration, and the blueprint requires simulation data to live apart from
-- live clinical records). If these tables exist in a database, they are now unmanaged.
-- 1) Back up first:  pg_dump --format=custom --table='sim_*' ... 
-- 2) Review row counts, then run on the target database inside a transaction.
BEGIN;
DROP TABLE IF EXISTS
  sim_run_events, sim_run_participants, sim_chat_messages, sim_clinical_notes,
  sim_nursing_observations, sim_orders, sim_prescriptions, sim_sessions,
  sim_case_runs, sim_cases, sim_hospital_departments, sim_hospitals, sim_departments,
  sim_cities, sim_regions, sim_drugs, sim_imaging_catalog, sim_lab_catalog,
  sim_audit_log, sim_users
CASCADE;
COMMIT;
