CREATE TYPE "ReferralUrgency" AS ENUM ('ROUTINE', 'URGENT', 'EMERGENCY');

ALTER TABLE "facility_referrals"
ADD COLUMN "urgency" "ReferralUrgency" NOT NULL DEFAULT 'ROUTINE',
ADD COLUMN "requested_response" TEXT;

ALTER TABLE "doctor_referrals"
ADD COLUMN "urgency" "ReferralUrgency" NOT NULL DEFAULT 'ROUTINE',
ADD COLUMN "requested_response" TEXT;

CREATE TABLE "doctor_referral_events" (
  "id" UUID NOT NULL,
  "referral_id" UUID NOT NULL,
  "status" "ReferralStatus" NOT NULL,
  "actor_id" UUID NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "doctor_referral_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "doctor_referral_events_referral_id_fkey"
    FOREIGN KEY ("referral_id") REFERENCES "doctor_referrals"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "doctor_referral_events_referral_id_created_at_idx"
ON "doctor_referral_events"("referral_id", "created_at" DESC);

CREATE TABLE "facility_referral_events" (
  "id" UUID NOT NULL,
  "referral_id" UUID NOT NULL,
  "status" "ReferralStatus" NOT NULL,
  "actor_id" UUID NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "facility_referral_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "facility_referral_events_referral_id_fkey"
    FOREIGN KEY ("referral_id") REFERENCES "facility_referrals"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "facility_referral_events_referral_id_created_at_idx"
ON "facility_referral_events"("referral_id", "created_at" DESC);
