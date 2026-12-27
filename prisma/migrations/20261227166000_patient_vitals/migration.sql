CREATE TABLE "patient_vitals" (
  "id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "type" VARCHAR(40) NOT NULL,
  "value" VARCHAR(80) NOT NULL,
  "unit" VARCHAR(20) NOT NULL,
  "recorded_at" TIMESTAMP(3) NOT NULL,
  "source" VARCHAR(40) NOT NULL,
  "recorded_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_vitals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_vitals_patient_id_fkey"
    FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "patient_vitals_patient_recorded_idx"
ON "patient_vitals"("patient_id", "recorded_at" DESC);
CREATE INDEX "patient_vitals_patient_type_recorded_idx"
ON "patient_vitals"("patient_id", "type", "recorded_at" DESC);
