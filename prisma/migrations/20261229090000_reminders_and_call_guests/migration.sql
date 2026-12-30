CREATE TYPE "ReminderChannel" AS ENUM ('SMS', 'WHATSAPP');
CREATE TYPE "CallGuestRole" AS ENUM ('CAREGIVER', 'INTERPRETER');
CREATE TYPE "CallInviteStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'REMOVED');

CREATE TABLE "reminder_subscriptions" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "channel" "ReminderChannel" NOT NULL,
  "phone" VARCHAR(20) NOT NULL,
  "verified_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "reminder_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reminder_deliveries" (
  "id" UUID NOT NULL,
  "appointment_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "channel" "ReminderChannel" NOT NULL,
  "window" VARCHAR(8) NOT NULL,
  "scheduled_at" TIMESTAMP(3) NOT NULL,
  "sent_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reminder_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "call_invites" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "role" "CallGuestRole" NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "phone" VARCHAR(20) NOT NULL,
  "status" "CallInviteStatus" NOT NULL DEFAULT 'PENDING',
  "token_hash" TEXT,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "call_invites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reminder_subscriptions_user_id_channel_key" ON "reminder_subscriptions"("user_id", "channel");
CREATE UNIQUE INDEX "reminder_deliveries_appointment_id_user_id_channel_window_s_key" ON "reminder_deliveries"("appointment_id", "user_id", "channel", "window", "scheduled_at");
CREATE UNIQUE INDEX "call_invites_token_hash_key" ON "call_invites"("token_hash");
CREATE INDEX "call_invites_session_id_idx" ON "call_invites"("session_id");

ALTER TABLE "reminder_subscriptions" ADD CONSTRAINT "reminder_subscriptions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "call_invites" ADD CONSTRAINT "call_invites_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
