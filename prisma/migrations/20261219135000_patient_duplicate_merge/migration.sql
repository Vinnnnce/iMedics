ALTER TABLE "patients"
  ADD COLUMN "merged_into_patient_id" UUID,
  ADD COLUMN "merged_at" TIMESTAMP(3),
  ADD COLUMN "merge_reason" VARCHAR(500),
  ADD COLUMN "merge_review_id" UUID;

CREATE UNIQUE INDEX "patients_merge_review_id_key" ON "patients"("merge_review_id");

ALTER TABLE "patients" ADD CONSTRAINT "patients_merged_into_patient_id_fkey"
  FOREIGN KEY ("merged_into_patient_id") REFERENCES "patients"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
