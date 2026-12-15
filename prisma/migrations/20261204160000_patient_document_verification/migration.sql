-- Patient-supplied documents are unverified until a clinician reviews them (blueprint §5).

-- CreateEnum
CREATE TYPE "DocumentSource" AS ENUM ('PATIENT_SUPPLIED', 'CLINICIAN_ADDED', 'FACILITY_ISSUED');

-- AlterTable
ALTER TABLE "patient_documents"
  ADD COLUMN "source" "DocumentSource" NOT NULL DEFAULT 'PATIENT_SUPPLIED',
  ADD COLUMN "verified_by_id" UUID,
  ADD COLUMN "verified_at" TIMESTAMP(3);

-- Existing rows: a file uploaded by a patient stays unverified; anything a clinician or facility added counts as verified.
UPDATE "patient_documents" d SET "source" = CASE WHEN d."issuing_facility_id" IS NOT NULL THEN 'FACILITY_ISSUED'::"DocumentSource" ELSE 'CLINICIAN_ADDED'::"DocumentSource" END,
  "verified_by_id" = d."uploaded_by_id", "verified_at" = d."created_at"
FROM "users" u WHERE u."id" = d."uploaded_by_id" AND u."role" <> 'PATIENT';

-- A file a clinician or facility supplied is verified by definition; only patient-supplied files can be unverified.
ALTER TABLE "patient_documents" ADD CONSTRAINT "patient_documents_verification_check"
  CHECK ("source" = 'PATIENT_SUPPLIED' OR ("verified_at" IS NOT NULL AND "verified_by_id" IS NOT NULL));

-- Once verified, who verified and when cannot be changed or removed.
CREATE OR REPLACE FUNCTION patient_document_verification_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.verified_at IS NOT NULL AND (NEW.verified_at IS DISTINCT FROM OLD.verified_at OR NEW.verified_by_id IS DISTINCT FROM OLD.verified_by_id OR NEW.source IS DISTINCT FROM OLD.source) THEN
    RAISE EXCEPTION 'a document verification is final' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER patient_documents_verification_final BEFORE UPDATE ON "patient_documents"
  FOR EACH ROW EXECUTE FUNCTION patient_document_verification_final();
