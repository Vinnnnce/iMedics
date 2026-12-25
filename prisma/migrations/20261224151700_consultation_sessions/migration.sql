CREATE TYPE "ConsultationSessionStatus" AS ENUM ('NOT_STARTED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "ConsultationConsentStatus" AS ENUM ('PENDING', 'GRANTED', 'DECLINED', 'WITHDRAWN');
CREATE TYPE "ConsultationTranscriptStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');

CREATE TABLE "consultation_sessions" (
  "id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "doctor_id" UUID NOT NULL,
  "appointment_id" UUID,
  "conversation_id" UUID,
  "status" "ConsultationSessionStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "started_at" TIMESTAMP(3),
  "paused_at" TIMESTAMP(3),
  "ended_at" TIMESTAMP(3),
  "soap_draft" JSONB NOT NULL DEFAULT '{}',
  "draft_report" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "consultation_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "consultation_recording_consents" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "captured_by_id" UUID NOT NULL,
  "status" "ConsultationConsentStatus" NOT NULL DEFAULT 'PENDING',
  "consent_version" VARCHAR(100) NOT NULL,
  "recording" BOOLEAN NOT NULL DEFAULT false,
  "ai_processing" BOOLEAN NOT NULL DEFAULT false,
  "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawn_at" TIMESTAMP(3),
  "withdrawal_reason" VARCHAR(1000),
  CONSTRAINT "consultation_recording_consents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "consultation_transcripts" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "status" "ConsultationTranscriptStatus" NOT NULL DEFAULT 'PENDING',
  "provider" VARCHAR(80) NOT NULL,
  "language" VARCHAR(20) NOT NULL DEFAULT 'en',
  "original_text" TEXT NOT NULL,
  "edited_text" TEXT,
  "started_at" TIMESTAMP(3),
  "stopped_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "consultation_transcripts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "consultation_recording_consents_session_id_key"
  ON "consultation_recording_consents"("session_id");
CREATE INDEX "consultation_recording_consents_patient_id_status_captured_at_idx"
  ON "consultation_recording_consents"("patient_id", "status", "captured_at");
CREATE UNIQUE INDEX "consultation_transcripts_session_id_version_key"
  ON "consultation_transcripts"("session_id", "version");
CREATE INDEX "consultation_transcripts_session_id_created_at_idx"
  ON "consultation_transcripts"("session_id", "created_at");
CREATE INDEX "consultation_sessions_patient_id_created_at_idx"
  ON "consultation_sessions"("patient_id", "created_at");
CREATE INDEX "consultation_sessions_doctor_id_status_started_at_idx"
  ON "consultation_sessions"("doctor_id", "status", "started_at");
CREATE INDEX "consultation_sessions_appointment_id_idx"
  ON "consultation_sessions"("appointment_id");

ALTER TABLE "consultation_sessions"
  ADD CONSTRAINT "consultation_sessions_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
  ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "consultation_sessions_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "consultation_sessions_doctor_id_fkey"
  FOREIGN KEY ("doctor_id") REFERENCES "doctor_profiles"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "consultation_recording_consents"
  ADD CONSTRAINT "consultation_recording_consents_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "consultation_sessions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "consultation_recording_consents_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "consultation_recording_consents_captured_by_id_fkey"
  FOREIGN KEY ("captured_by_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "consultation_transcripts"
  ADD CONSTRAINT "consultation_transcripts_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "consultation_sessions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
