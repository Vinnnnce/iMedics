CREATE TYPE "MedicalHistorySource" AS ENUM ('PATIENT_REPORTED', 'CLINICIAN_ENTERED', 'FACILITY_AUTHORISED');

ALTER TABLE "medical_histories"
ADD COLUMN "source" "MedicalHistorySource" NOT NULL DEFAULT 'PATIENT_REPORTED',
ADD COLUMN "entered_by_id" UUID,
ADD COLUMN "verified_by_id" UUID,
ADD COLUMN "verified_at" TIMESTAMP(3);

CREATE INDEX "medical_histories_patient_source_created_idx"
ON "medical_histories"("patient_id", "source", "created_at" DESC);
