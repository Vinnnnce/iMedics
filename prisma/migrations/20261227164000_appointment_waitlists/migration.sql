CREATE TYPE "AppointmentWaitlistStatus" AS ENUM ('WAITING', 'OFFERED', 'BOOKED', 'CANCELLED', 'EXPIRED');

CREATE TABLE "appointment_waitlists" (
  "id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "doctor_id" UUID NOT NULL,
  "earliest_at" TIMESTAMP(3) NOT NULL,
  "latest_at" TIMESTAMP(3) NOT NULL,
  "mode" "AppointmentMode" NOT NULL DEFAULT 'VIDEO',
  "reason" TEXT,
  "status" "AppointmentWaitlistStatus" NOT NULL DEFAULT 'WAITING',
  "offered_at" TIMESTAMP(3),
  "offered_slot_at" TIMESTAMP(3),
  "expires_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "appointment_waitlists_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appointment_waitlists_patient_id_fkey"
    FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "appointment_waitlists_doctor_id_fkey"
    FOREIGN KEY ("doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "appointment_waitlists_range_check" CHECK ("latest_at" > "earliest_at")
);

CREATE INDEX "appointment_waitlists_doctor_status_earliest_idx"
ON "appointment_waitlists"("doctor_id", "status", "earliest_at");
CREATE INDEX "appointment_waitlists_patient_status_created_idx"
ON "appointment_waitlists"("patient_id", "status", "created_at" DESC);
