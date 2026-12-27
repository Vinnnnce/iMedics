CREATE TYPE "PrescriptionRefillStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'CANCELLED');

CREATE TABLE "prescription_refill_requests" (
  "id" UUID NOT NULL,
  "prescription_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "requested_by_id" UUID NOT NULL,
  "status" "PrescriptionRefillStatus" NOT NULL DEFAULT 'PENDING',
  "note" VARCHAR(500),
  "decided_by_id" UUID,
  "decided_at" TIMESTAMP(3),
  "decision_note" VARCHAR(500),
  "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "prescription_refill_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "prescription_refill_requests_prescription_id_fkey"
    FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "prescription_refill_requests_patient_id_fkey"
    FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "prescription_refill_requests_patient_status_requested_idx"
ON "prescription_refill_requests"("patient_id", "status", "requested_at" DESC);
CREATE INDEX "prescription_refill_requests_prescription_status_requested_idx"
ON "prescription_refill_requests"("prescription_id", "status", "requested_at" DESC);
