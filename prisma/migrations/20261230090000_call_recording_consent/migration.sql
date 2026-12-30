ALTER TABLE "call_sessions"
  ADD COLUMN "recording_consent_at" TIMESTAMP(3),
  ADD COLUMN "ai_consent_at" TIMESTAMP(3),
  ADD COLUMN "recording" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "room_sids" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "call_invites" ADD COLUMN "recording_consent_at" TIMESTAMP(3);

CREATE TABLE "call_audio" (
  "storage_key" TEXT NOT NULL,
  "session_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "call_audio_pkey" PRIMARY KEY ("storage_key")
);
CREATE INDEX "call_audio_session_id_idx" ON "call_audio"("session_id");
ALTER TABLE "call_audio" ADD CONSTRAINT "call_audio_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
