-- Authorised representatives (blueprint §5, FR-013, decision D4). Additive only.

-- CreateEnum
CREATE TYPE "CaregiverGrantStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED', 'DECLINED');

-- CreateEnum
CREATE TYPE "CaregiverGrantEventType" AS ENUM ('INVITED', 'ACCEPTED', 'DECLINED', 'REVOKED', 'VIEWED');

-- CreateTable
CREATE TABLE "caregiver_grants" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "grantee_email" VARCHAR(254) NOT NULL,
    "grantee_user_id" UUID,
    "relationship" VARCHAR(40) NOT NULL,
    "scopes" TEXT[],
    "status" "CaregiverGrantStatus" NOT NULL DEFAULT 'PENDING',
    "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "responded_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_reason" VARCHAR(300),
    "created_by_id" UUID NOT NULL,

    CONSTRAINT "caregiver_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "caregiver_grant_events" (
    "id" UUID NOT NULL,
    "grant_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "event_type" "CaregiverGrantEventType" NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "details" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "caregiver_grant_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "caregiver_grants_patient_id_status_idx" ON "caregiver_grants"("patient_id", "status");
CREATE INDEX "caregiver_grants_grantee_email_status_idx" ON "caregiver_grants"("grantee_email", "status");
CREATE INDEX "caregiver_grants_grantee_user_id_status_idx" ON "caregiver_grants"("grantee_user_id", "status");
CREATE INDEX "caregiver_grant_events_grant_id_created_at_idx" ON "caregiver_grant_events"("grant_id", "created_at");
CREATE INDEX "caregiver_grant_events_patient_id_created_at_idx" ON "caregiver_grant_events"("patient_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "caregiver_grants" ADD CONSTRAINT "caregiver_grants_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "caregiver_grant_events" ADD CONSTRAINT "caregiver_grant_events_grant_id_fkey" FOREIGN KEY ("grant_id") REFERENCES "caregiver_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules the database enforces regardless of application code.
ALTER TABLE "caregiver_grants" ADD CONSTRAINT "caregiver_grants_scopes_check" CHECK (cardinality("scopes") > 0);
ALTER TABLE "caregiver_grants" ADD CONSTRAINT "caregiver_grants_expiry_check" CHECK ("expires_at" > "invited_at");
ALTER TABLE "caregiver_grants" ADD CONSTRAINT "caregiver_grants_state_check" CHECK (
  ("status" = 'PENDING' AND "grantee_user_id" IS NULL AND "revoked_at" IS NULL)
  OR ("status" = 'ACTIVE' AND "grantee_user_id" IS NOT NULL AND "responded_at" IS NOT NULL AND "revoked_at" IS NULL)
  OR ("status" = 'DECLINED' AND "responded_at" IS NOT NULL)
  OR ("status" = 'REVOKED' AND "revoked_at" IS NOT NULL)
);

-- A revoked or declined grant is final: access cannot be quietly re-opened by editing the row.
CREATE OR REPLACE FUNCTION caregiver_grant_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('REVOKED', 'DECLINED') THEN
    RAISE EXCEPTION 'a % caregiver grant is final; invite again instead', OLD.status USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- The patient, scopes and invited address of a grant never change after it is created.
  IF NEW.patient_id <> OLD.patient_id OR NEW.grantee_email <> OLD.grantee_email OR NEW.scopes <> OLD.scopes OR NEW.created_by_id <> OLD.created_by_id THEN
    RAISE EXCEPTION 'a caregiver grant''s patient, address and scopes cannot be edited; revoke and invite again' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER caregiver_grants_final BEFORE UPDATE ON "caregiver_grants"
  FOR EACH ROW EXECUTE FUNCTION caregiver_grant_final();

-- The consent history is append-only.
CREATE OR REPLACE FUNCTION caregiver_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'caregiver grant events are append-only (% on %)', TG_OP, TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
CREATE TRIGGER caregiver_grant_events_append_only BEFORE UPDATE OR DELETE ON "caregiver_grant_events"
  FOR EACH ROW EXECUTE FUNCTION caregiver_events_append_only();
