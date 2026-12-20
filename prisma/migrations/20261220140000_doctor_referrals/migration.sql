-- Doctor-to-doctor referrals. Additive: existing facility referrals are untouched.

CREATE TABLE "doctor_referrals" (
  "id" UUID NOT NULL,
  "from_doctor_id" UUID NOT NULL,
  "to_doctor_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "case_id" UUID,
  "note" TEXT NOT NULL,
  "response_note" TEXT,
  "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
  "handled_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "doctor_referrals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "doctor_referrals_to_doctor_id_status_idx" ON "doctor_referrals"("to_doctor_id", "status");
CREATE INDEX "doctor_referrals_from_doctor_id_idx" ON "doctor_referrals"("from_doctor_id");
CREATE INDEX "doctor_referrals_patient_id_idx" ON "doctor_referrals"("patient_id");

ALTER TABLE "doctor_referrals"
  ADD CONSTRAINT "doctor_referrals_from_doctor_id_fkey"
  FOREIGN KEY ("from_doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doctor_referrals"
  ADD CONSTRAINT "doctor_referrals_to_doctor_id_fkey"
  FOREIGN KEY ("to_doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doctor_referrals"
  ADD CONSTRAINT "doctor_referrals_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doctor_referrals"
  ADD CONSTRAINT "doctor_referrals_case_id_fkey"
  FOREIGN KEY ("case_id") REFERENCES "care_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
