CREATE TYPE "PatientConsentAction" AS ENUM (
  'TREATMENT',
  'SURGICAL_PROCEDURE',
  'DIAGNOSTIC_PROCEDURE',
  'DATA_DISCLOSURE',
  'RECORD_RELEASE',
  'MEDIA_RELEASE',
  'RESEARCH',
  'EMERGENCY_CARE',
  'REPRESENTATIVE_AUTHORIZATION'
);

CREATE TYPE "PatientConsentStatus" AS ENUM ('GRANTED', 'DENIED', 'WITHDRAWN', 'EXPIRED');

CREATE TABLE "patient_consent_records" (
  "id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "action" "PatientConsentAction" NOT NULL,
  "status" "PatientConsentStatus" NOT NULL DEFAULT 'GRANTED',
  "legal_basis" "PatientDataRequestLegalBasis" NOT NULL,
  "resource_type" VARCHAR(80) NOT NULL,
  "resource_id" UUID,
  "scope" JSONB NOT NULL DEFAULT '{}',
  "version" VARCHAR(100) NOT NULL,
  "source" VARCHAR(40) NOT NULL,
  "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3),
  "withdrawn_at" TIMESTAMP(3),
  "withdrawal_reason" VARCHAR(1000),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "patient_consent_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_consent_records_withdrawal_check" CHECK (
    ("status" = 'WITHDRAWN' AND "withdrawn_at" IS NOT NULL)
    OR ("status" <> 'WITHDRAWN')
  )
);

CREATE INDEX "patient_consent_records_patient_id_action_status_captured_at_idx"
  ON "patient_consent_records"("patient_id", "action", "status", "captured_at");
CREATE INDEX "patient_consent_records_facility_id_action_status_idx"
  ON "patient_consent_records"("facility_id", "action", "status");
CREATE INDEX "patient_consent_records_resource_type_resource_id_idx"
  ON "patient_consent_records"("resource_type", "resource_id");

ALTER TABLE "patient_consent_records" ADD CONSTRAINT "patient_consent_records_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "patient_consent_records" ADD CONSTRAINT "patient_consent_records_facility_id_fkey"
  FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_consent_records" ADD CONSTRAINT "patient_consent_records_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "patient_consent_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_consent_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "patient_consent_records"
  USING (app_facility_visible(facility_id))
  WITH CHECK (app_facility_visible(facility_id));
