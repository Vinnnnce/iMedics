-- Patient-approved access for external FHIR apps. Additive only.
CREATE TABLE "fhir_grants" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "client_id" VARCHAR(120) NOT NULL,
    "client_name" VARCHAR(160) NOT NULL,
    "scopes" TEXT[],
    "redirect_uri" TEXT NOT NULL,
    "code_challenge" VARCHAR(128) NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "code_expires_at" TIMESTAMP(3) NOT NULL,
    "code_used_at" TIMESTAMP(3),
    "token_hash" VARCHAR(64),
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fhir_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fhir_grants_code_hash_key" ON "fhir_grants"("code_hash");
CREATE UNIQUE INDEX "fhir_grants_token_hash_key" ON "fhir_grants"("token_hash");
CREATE INDEX "fhir_grants_patient_id_created_at_idx" ON "fhir_grants"("patient_id", "created_at");

ALTER TABLE "fhir_grants" ADD CONSTRAINT "fhir_grants_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
