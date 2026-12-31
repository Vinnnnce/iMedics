CREATE TABLE "patient_studies" (
  "id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "uploaded_by_id" UUID NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "study_uid" VARCHAR(128) NOT NULL,
  "modality" VARCHAR(40) NOT NULL,
  "study_date" VARCHAR(8),
  "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_studies_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "patient_study_images" (
  "storage_key" TEXT NOT NULL,
  "study_id" UUID NOT NULL,
  "series_number" INTEGER NOT NULL DEFAULT 0,
  "instance_number" INTEGER NOT NULL DEFAULT 0,
  "frames" INTEGER NOT NULL DEFAULT 1,
  "size_bytes" INTEGER NOT NULL,
  CONSTRAINT "patient_study_images_pkey" PRIMARY KEY ("storage_key")
);
CREATE UNIQUE INDEX "patient_studies_patient_id_study_uid_key" ON "patient_studies"("patient_id", "study_uid");
CREATE INDEX "patient_studies_patient_id_created_at_idx" ON "patient_studies"("patient_id", "created_at");
CREATE INDEX "patient_study_images_study_id_idx" ON "patient_study_images"("study_id");
ALTER TABLE "patient_study_images" ADD CONSTRAINT "patient_study_images_study_id_fkey"
  FOREIGN KEY ("study_id") REFERENCES "patient_studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
