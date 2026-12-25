ALTER TABLE "consultation_sessions"
ADD COLUMN "consultation_id" UUID;

CREATE UNIQUE INDEX "consultation_sessions_consultation_id_key"
ON "consultation_sessions"("consultation_id");

ALTER TABLE "consultation_sessions"
ADD CONSTRAINT "consultation_sessions_consultation_id_fkey"
FOREIGN KEY ("consultation_id") REFERENCES "consultations"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
