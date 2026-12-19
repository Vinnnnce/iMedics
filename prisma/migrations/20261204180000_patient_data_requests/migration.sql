CREATE TYPE "PatientDataRequestType" AS ENUM ('ACCESS', 'CORRECTION', 'DISCLOSURE');
CREATE TYPE "PatientDataRequestStatus" AS ENUM ('PENDING', 'IN_REVIEW', 'FULFILLED', 'DENIED', 'CANCELLED');

CREATE TABLE "patient_data_requests" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "clinical_document_id" UUID,
    "type" "PatientDataRequestType" NOT NULL,
    "status" "PatientDataRequestStatus" NOT NULL DEFAULT 'PENDING',
    "details" VARCHAR(4000) NOT NULL,
    "response" VARCHAR(4000),
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "patient_data_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "patient_data_requests_resolution_check" CHECK (
      ("status" IN ('PENDING', 'IN_REVIEW') AND "resolved_by_id" IS NULL AND "resolved_at" IS NULL)
      OR ("status" IN ('FULFILLED', 'DENIED') AND "resolved_by_id" IS NOT NULL AND "resolved_at" IS NOT NULL AND "response" IS NOT NULL)
      OR ("status" = 'CANCELLED' AND "resolved_by_id" IS NULL AND "resolved_at" IS NOT NULL)
    )
);

CREATE INDEX "patient_data_requests_patient_id_created_at_idx" ON "patient_data_requests"("patient_id", "created_at");
CREATE INDEX "patient_data_requests_facility_id_status_created_at_idx" ON "patient_data_requests"("facility_id", "status", "created_at");

ALTER TABLE "patient_data_requests" ADD CONSTRAINT "patient_data_requests_clinical_document_id_fkey" FOREIGN KEY ("clinical_document_id") REFERENCES "clinical_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "patient_data_requests" ADD CONSTRAINT "patient_data_requests_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_data_requests" ADD CONSTRAINT "patient_data_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "patient_data_requests" ADD CONSTRAINT "patient_data_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "patient_data_requests" ADD CONSTRAINT "patient_data_requests_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "patient_data_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_data_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "patient_data_requests" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
