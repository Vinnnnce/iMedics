-- Pharmacy dispensing (blueprint §4, §8.3). Additive only.

-- CreateEnum
CREATE TYPE "FulfilmentStatus" AS ENUM ('REQUESTED', 'VERIFIED', 'PARTIALLY_DISPENSED', 'DISPENSED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "prescription_fulfilments" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "prescription_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "status" "FulfilmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMP(3),
    "verification_notes" VARCHAR(500),
    "safety_alerts" JSONB,
    "rejected_reason" VARCHAR(300),
    "counselled_by_id" UUID,
    "counselled_at" TIMESTAMP(3),
    "counselling_notes" VARCHAR(500),
    "patient_acknowledged_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prescription_fulfilments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_fulfilment_items" (
    "id" UUID NOT NULL,
    "fulfilment_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "prescription_item_id" UUID NOT NULL,
    "drug_name" VARCHAR(160) NOT NULL,
    "quantity_prescribed" INTEGER NOT NULL,
    "quantity_dispensed" INTEGER NOT NULL DEFAULT 0,
    "substituted_with" VARCHAR(160),
    "substitution_reason" VARCHAR(300),
    "substitution_approved_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prescription_fulfilment_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_dispenses" (
    "id" UUID NOT NULL,
    "fulfilment_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "medication_name" VARCHAR(160) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "allocations" JSONB NOT NULL,
    "controlled" BOOLEAN NOT NULL DEFAULT false,
    "second_approver_id" UUID,
    "dispensed_by_id" UUID NOT NULL,
    "dispensed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prescription_dispenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prescription_fulfilments_facility_id_prescription_id_key" ON "prescription_fulfilments"("facility_id", "prescription_id");
CREATE INDEX "prescription_fulfilments_facility_id_status_requested_at_idx" ON "prescription_fulfilments"("facility_id", "status", "requested_at" DESC);
CREATE INDEX "prescription_fulfilments_patient_id_requested_at_idx" ON "prescription_fulfilments"("patient_id", "requested_at" DESC);
CREATE UNIQUE INDEX "fulfilment_items_pair_key" ON "prescription_fulfilment_items"("fulfilment_id", "prescription_item_id");
CREATE INDEX "prescription_dispenses_fulfilment_id_dispensed_at_idx" ON "prescription_dispenses"("fulfilment_id", "dispensed_at");
CREATE INDEX "prescription_dispenses_facility_id_dispensed_at_idx" ON "prescription_dispenses"("facility_id", "dispensed_at" DESC);

-- AddForeignKey
ALTER TABLE "prescription_fulfilments" ADD CONSTRAINT "prescription_fulfilments_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prescription_fulfilments" ADD CONSTRAINT "prescription_fulfilments_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prescription_fulfilments" ADD CONSTRAINT "prescription_fulfilments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prescription_fulfilment_items" ADD CONSTRAINT "prescription_fulfilment_items_fulfilment_id_fkey" FOREIGN KEY ("fulfilment_id") REFERENCES "prescription_fulfilments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "prescription_dispenses" ADD CONSTRAINT "prescription_dispenses_fulfilment_id_fkey" FOREIGN KEY ("fulfilment_id") REFERENCES "prescription_fulfilments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prescription_dispenses" ADD CONSTRAINT "prescription_dispenses_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "prescription_fulfilment_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the database enforces regardless of application code.
ALTER TABLE "prescription_fulfilment_items" ADD CONSTRAINT "prescription_fulfilment_items_quantity_check"
  CHECK ("quantity_prescribed" >= 0 AND "quantity_dispensed" >= 0 AND "quantity_dispensed" <= "quantity_prescribed");
ALTER TABLE "prescription_dispenses" ADD CONSTRAINT "prescription_dispenses_quantity_check" CHECK ("quantity" > 0);
-- A controlled medicine always needs a second person, and never the dispenser themselves.
ALTER TABLE "prescription_dispenses" ADD CONSTRAINT "prescription_dispenses_controlled_check"
  CHECK (NOT "controlled" OR ("second_approver_id" IS NOT NULL AND "second_approver_id" <> "dispensed_by_id"));
ALTER TABLE "prescription_fulfilments" ADD CONSTRAINT "prescription_fulfilments_completed_check"
  CHECK ("completed_at" IS NULL OR ("status" = 'DISPENSED' AND "counselled_at" IS NOT NULL AND "patient_acknowledged_at" IS NOT NULL));

-- Each act of dispensing is a permanent record.
CREATE OR REPLACE FUNCTION dispensing_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'dispense records are append-only (% on %)', TG_OP, TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
CREATE TRIGGER prescription_dispenses_append_only BEFORE UPDATE OR DELETE ON "prescription_dispenses"
  FOR EACH ROW EXECUTE FUNCTION dispensing_append_only();

-- A rejected or cancelled request is final.
CREATE OR REPLACE FUNCTION fulfilment_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('REJECTED', 'CANCELLED') THEN
    RAISE EXCEPTION 'a % request is final', OLD.status USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER prescription_fulfilments_final BEFORE UPDATE ON "prescription_fulfilments"
  FOR EACH ROW EXECUTE FUNCTION fulfilment_final();

-- Facility isolation at the database layer.
ALTER TABLE "prescription_fulfilments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "prescription_fulfilments" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "prescription_fulfilments" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
ALTER TABLE "prescription_fulfilment_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "prescription_fulfilment_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "prescription_fulfilment_items" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
ALTER TABLE "prescription_dispenses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "prescription_dispenses" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "prescription_dispenses" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
