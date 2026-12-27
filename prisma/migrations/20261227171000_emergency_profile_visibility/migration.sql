CREATE TYPE "EmergencyProfileVisibility" AS ENUM ('PRIVATE', 'CARE_TEAM', 'EMERGENCY_AUTHORITIES');

ALTER TABLE "patients"
ADD COLUMN "emergency_profile_visibility" "EmergencyProfileVisibility" NOT NULL DEFAULT 'PRIVATE',
ADD COLUMN "emergency_profile_updated_at" TIMESTAMP(3);
