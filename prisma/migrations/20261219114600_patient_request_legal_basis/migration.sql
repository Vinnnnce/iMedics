CREATE TYPE "PatientDataRequestLegalBasis" AS ENUM (
  'PATIENT_AUTHORIZATION',
  'CONSENT',
  'CONTRACT',
  'LEGAL_OBLIGATION',
  'PUBLIC_TASK',
  'VITAL_INTEREST',
  'LEGITIMATE_INTEREST',
  'EMERGENCY_CARE'
);

ALTER TABLE "patient_data_requests"
  ADD COLUMN "legal_basis" "PatientDataRequestLegalBasis" NOT NULL DEFAULT 'PATIENT_AUTHORIZATION',
  ADD COLUMN "consent_captured_at" TIMESTAMP(3),
  ADD COLUMN "consent_version" VARCHAR(100);
