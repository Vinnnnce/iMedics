-- Location-aware provider discovery and consultation languages.
-- Additive only: existing provider, patient and facility rows are preserved.

CREATE TYPE "LanguageProficiency" AS ENUM ('NATIVE', 'FLUENT', 'PROFESSIONAL', 'CONVERSATIONAL', 'BASIC');

ALTER TABLE "doctor_profiles"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "city" VARCHAR(120),
  ADD COLUMN "state" VARCHAR(120),
  ADD COLUMN "country" VARCHAR(2),
  ADD COLUMN "postal_code" VARCHAR(20);

ALTER TABLE "lab_staff_profiles"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "postal_code" VARCHAR(20);

CREATE TABLE "supported_languages" (
  "code" VARCHAR(10) NOT NULL,
  "name" VARCHAR(80) NOT NULL,
  "native_name" VARCHAR(80),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "supported_languages_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "doctor_consultation_languages" (
  "id" UUID NOT NULL,
  "doctor_id" UUID NOT NULL,
  "language_code" VARCHAR(10) NOT NULL,
  "proficiency" "LanguageProficiency" NOT NULL DEFAULT 'PROFESSIONAL',
  "verified" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "doctor_consultation_languages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "patient_language_preferences" (
  "id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "language_code" VARCHAR(10) NOT NULL,
  "rank" INTEGER NOT NULL DEFAULT 0,
  "requires_interpreter" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "patient_language_preferences_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "doctor_profiles_city_state_idx" ON "doctor_profiles"("city", "state");
CREATE INDEX "doctor_profiles_country_idx" ON "doctor_profiles"("country");
CREATE INDEX "doctor_profiles_latitude_longitude_idx" ON "doctor_profiles"("latitude", "longitude");
CREATE INDEX "lab_staff_profiles_city_state_idx" ON "lab_staff_profiles"("city", "state");
CREATE INDEX "lab_staff_profiles_latitude_longitude_idx" ON "lab_staff_profiles"("latitude", "longitude");
CREATE INDEX "supported_languages_active_sort_order_idx" ON "supported_languages"("active", "sort_order");
CREATE UNIQUE INDEX "doctor_consultation_languages_doctor_id_language_code_key" ON "doctor_consultation_languages"("doctor_id", "language_code");
CREATE INDEX "doctor_consultation_languages_language_code_idx" ON "doctor_consultation_languages"("language_code");
CREATE UNIQUE INDEX "patient_language_preferences_patient_id_language_code_key" ON "patient_language_preferences"("patient_id", "language_code");
CREATE INDEX "patient_language_preferences_patient_id_rank_idx" ON "patient_language_preferences"("patient_id", "rank");
CREATE INDEX "patient_language_preferences_language_code_idx" ON "patient_language_preferences"("language_code");

ALTER TABLE "doctor_consultation_languages"
  ADD CONSTRAINT "doctor_consultation_languages_doctor_id_fkey"
  FOREIGN KEY ("doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "patient_language_preferences"
  ADD CONSTRAINT "patient_language_preferences_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Baseline catalogue. Administrators can add or deactivate languages without a code change.
INSERT INTO "supported_languages" ("code", "name", "native_name", "sort_order") VALUES
  ('en', 'English', 'English', 10),
  ('nl', 'Dutch', 'Nederlands', 20),
  ('fr', 'French', 'Français', 30),
  ('de', 'German', 'Deutsch', 40),
  ('es', 'Spanish', 'Español', 50),
  ('pt', 'Portuguese', 'Português', 60),
  ('ar', 'Arabic', 'العربية', 70),
  ('ha', 'Hausa', 'Hausa', 80),
  ('yo', 'Yoruba', 'Yorùbá', 90),
  ('ig', 'Igbo', 'Igbo', 100),
  ('sw', 'Swahili', 'Kiswahili', 110),
  ('am', 'Amharic', 'አማርኛ', 120),
  ('af', 'Afrikaans', 'Afrikaans', 130),
  ('zh', 'Chinese', '中文', 140),
  ('hi', 'Hindi', 'हिन्दी', 150),
  ('ur', 'Urdu', 'اردو', 160),
  ('tr', 'Turkish', 'Türkçe', 170),
  ('it', 'Italian', 'Italiano', 180),
  ('ru', 'Russian', 'Русский', 190),
  ('pl', 'Polish', 'Polski', 200),
  ('so', 'Somali', 'Soomaali', 210),
  ('ff', 'Fula', 'Fulfulde', 220),
  ('bm', 'Bambara', 'Bamanankan', 230)
ON CONFLICT ("code") DO NOTHING;
