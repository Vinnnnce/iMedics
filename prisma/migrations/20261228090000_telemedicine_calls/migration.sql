CREATE TYPE "CallEventType" AS ENUM ('JOINED', 'LEFT', 'ROOM_ENDED');
CREATE TYPE "CallParticipantRole" AS ENUM ('PATIENT', 'DOCTOR');

CREATE TABLE "call_sessions" (
  "id" UUID NOT NULL,
  "appointment_id" UUID NOT NULL,
  "room_name" TEXT NOT NULL,
  "ended_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "call_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "call_events" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "type" "CallEventType" NOT NULL,
  "participant" "CallParticipantRole",
  "provider_key" TEXT NOT NULL,
  "occurred_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "call_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "call_sessions_appointment_id_key" ON "call_sessions"("appointment_id");
CREATE UNIQUE INDEX "call_sessions_room_name_key" ON "call_sessions"("room_name");
CREATE UNIQUE INDEX "call_events_provider_key_key" ON "call_events"("provider_key");
CREATE INDEX "call_events_session_id_occurred_at_idx" ON "call_events"("session_id", "occurred_at");
CREATE INDEX "call_events_occurred_at_idx" ON "call_events"("occurred_at");

ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "call_events" ADD CONSTRAINT "call_events_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
