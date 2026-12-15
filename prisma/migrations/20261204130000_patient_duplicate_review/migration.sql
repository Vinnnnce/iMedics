-- Master patient index: governed duplicate review (blueprint §4, decision D3). Additive only.

-- CreateEnum
CREATE TYPE "DuplicateReviewStatus" AS ENUM ('PENDING', 'NOT_DUPLICATE', 'CONFIRMED_DUPLICATE');

-- CreateTable
CREATE TABLE "patient_duplicate_reviews" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "patient_a_id" UUID NOT NULL,
    "patient_b_id" UUID NOT NULL,
    "score" DECIMAL(4,3) NOT NULL,
    "reasons" TEXT[],
    "status" "DuplicateReviewStatus" NOT NULL DEFAULT 'PENDING',
    "detected_by_id" UUID NOT NULL,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "decision_note" VARCHAR(500),
    "survivor_patient_id" UUID,

    CONSTRAINT "patient_duplicate_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "patient_duplicate_reviews_pair_key" ON "patient_duplicate_reviews"("facility_id", "patient_a_id", "patient_b_id");
CREATE INDEX "patient_duplicate_reviews_facility_id_status_detected_at_idx" ON "patient_duplicate_reviews"("facility_id", "status", "detected_at" DESC);

-- AddForeignKey
ALTER TABLE "patient_duplicate_reviews" ADD CONSTRAINT "patient_duplicate_reviews_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_duplicate_reviews" ADD CONSTRAINT "patient_duplicate_reviews_patient_a_id_fkey" FOREIGN KEY ("patient_a_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_duplicate_reviews" ADD CONSTRAINT "patient_duplicate_reviews_patient_b_id_fkey" FOREIGN KEY ("patient_b_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity rules enforced by the database.
ALTER TABLE "patient_duplicate_reviews" ADD CONSTRAINT "patient_duplicate_reviews_pair_order_check" CHECK ("patient_a_id" < "patient_b_id");
ALTER TABLE "patient_duplicate_reviews" ADD CONSTRAINT "patient_duplicate_reviews_decision_check" CHECK (
  ("status" = 'PENDING' AND "decided_by_id" IS NULL AND "decided_at" IS NULL AND "survivor_patient_id" IS NULL)
  OR ("status" = 'NOT_DUPLICATE' AND "decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "survivor_patient_id" IS NULL)
  OR ("status" = 'CONFIRMED_DUPLICATE' AND "decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL
      AND "survivor_patient_id" IN ("patient_a_id", "patient_b_id"))
);

-- A decision is final: once decided, a review cannot be edited or removed.
CREATE OR REPLACE FUNCTION duplicate_review_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'PENDING' THEN
    RAISE EXCEPTION 'a decided duplicate review is final' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER patient_duplicate_reviews_final BEFORE UPDATE OR DELETE ON "patient_duplicate_reviews"
  FOR EACH ROW EXECUTE FUNCTION duplicate_review_final();

-- Facility isolation at the database layer.
ALTER TABLE "patient_duplicate_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_duplicate_reviews" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "patient_duplicate_reviews" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
