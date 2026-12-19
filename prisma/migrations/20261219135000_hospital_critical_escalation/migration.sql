ALTER TABLE "hospital_settings"
  ADD COLUMN "critical_escalation_minutes" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "critical_escalation_user_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
