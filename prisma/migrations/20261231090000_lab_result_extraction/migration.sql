ALTER TABLE "lab_results"
  ADD COLUMN "ai_consent_at" TIMESTAMP(3),
  ADD COLUMN "investigation_item_id" UUID;
