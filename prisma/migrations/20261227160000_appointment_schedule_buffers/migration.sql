ALTER TABLE "doctor_schedules"
ADD COLUMN "buffer_minutes" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "doctor_schedules"
ADD CONSTRAINT "doctor_schedules_buffer_minutes_check"
CHECK ("buffer_minutes" >= 0 AND "buffer_minutes" <= 60);

ALTER TABLE "appointments"
ADD COLUMN "buffer_minutes" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "appointments"
ADD CONSTRAINT "appointments_buffer_minutes_check"
CHECK ("buffer_minutes" >= 0 AND "buffer_minutes" <= 60);
