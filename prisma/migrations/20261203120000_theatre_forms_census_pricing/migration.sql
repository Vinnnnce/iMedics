-- CreateEnum
CREATE TYPE "OperationStatus" AS ENUM ('SCHEDULED', 'CONFIRMED', 'PATIENT_PREP', 'IN_THEATRE', 'IN_PROGRESS', 'COMPLETED', 'POSTOP_RECOVERY', 'CANCELLED', 'POSTPONED');

-- CreateEnum
CREATE TYPE "OperationUrgency" AS ENUM ('ELECTIVE', 'EMERGENCY');

-- AlterTable
ALTER TABLE "subscription_plans" ADD COLUMN     "addons" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "annual_price" DECIMAL(12,2),
ADD COLUMN     "audience_kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "billing_interval" VARCHAR(20) NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "description" TEXT,
ADD COLUMN     "effective_from" TIMESTAMP(3),
ADD COLUMN     "feature_list" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "limits" JSONB,
ADD COLUMN     "promo_label" VARCHAR(60),
ADD COLUMN     "published_at" TIMESTAMP(3),
ADD COLUMN     "recommended" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "status" VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
ADD COLUMN     "trial_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updated_by_id" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "operation_theatres" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(40),
    "department_id" UUID,
    "location" VARCHAR(160),
    "status" VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    "equipment" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operation_theatres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "admission_id" UUID,
    "theatre_id" UUID,
    "department_id" UUID,
    "subdepartment_id" UUID,
    "operation_number" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(80),
    "classification" VARCHAR(40),
    "urgency" "OperationUrgency" NOT NULL DEFAULT 'ELECTIVE',
    "diagnosis" TEXT,
    "secondaryDiagnosis" TEXT,
    "plannedProcedure" TEXT,
    "anaesthesia_type" VARCHAR(80),
    "special_requirements" TEXT,
    "equipment" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scheduled_date" DATE NOT NULL,
    "scheduled_start" TIMESTAMP(3) NOT NULL,
    "expected_minutes" INTEGER NOT NULL DEFAULT 60,
    "expected_end" TIMESTAMP(3) NOT NULL,
    "actual_start" TIMESTAMP(3),
    "actual_end" TIMESTAMP(3),
    "status" "OperationStatus" NOT NULL DEFAULT 'SCHEDULED',
    "preop_assessment_status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "consent_status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "blood_group" VARCHAR(8),
    "rhesus_factor" VARCHAR(8),
    "blood_group_source" VARCHAR(120),
    "estimated_blood_loss_ml" INTEGER,
    "actual_blood_loss_ml" INTEGER,
    "transfusion_required" BOOLEAN NOT NULL DEFAULT false,
    "blood_units_requested" INTEGER NOT NULL DEFAULT 0,
    "blood_units_crossmatched" INTEGER NOT NULL DEFAULT 0,
    "blood_bank_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "postop_destination" VARCHAR(120),
    "postop_diagnosis" TEXT,
    "postop_notes" TEXT,
    "complications" TEXT,
    "theatre_notes" TEXT,
    "cancellation_reason" TEXT,
    "postponed_reason" TEXT,
    "override_reason" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operation_team_members" (
    "id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "role" VARCHAR(40) NOT NULL,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operation_team_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operation_status_events" (
    "id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "status" "OperationStatus" NOT NULL,
    "note" TEXT,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operation_status_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pricing_plan_versions" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "monthly_price" DECIMAL(12,2) NOT NULL,
    "annual_price" DECIMAL(12,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'NGN',
    "snapshot" JSONB NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
    "effective_from" TIMESTAMP(3),
    "published_at" TIMESTAMP(3),
    "created_by_id" UUID,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pricing_plan_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "operation_theatres_facility_id_active_idx" ON "operation_theatres"("facility_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "operation_theatres_facility_id_name_key" ON "operation_theatres"("facility_id", "name");

-- CreateIndex
CREATE INDEX "operations_facility_id_scheduled_start_idx" ON "operations"("facility_id", "scheduled_start");

-- CreateIndex
CREATE INDEX "operations_facility_id_status_idx" ON "operations"("facility_id", "status");

-- CreateIndex
CREATE INDEX "operations_patient_id_scheduled_start_idx" ON "operations"("patient_id", "scheduled_start" DESC);

-- CreateIndex
CREATE INDEX "operations_theatre_id_scheduled_start_idx" ON "operations"("theatre_id", "scheduled_start");

-- CreateIndex
CREATE UNIQUE INDEX "operations_facility_id_operation_number_key" ON "operations"("facility_id", "operation_number");

-- CreateIndex
CREATE INDEX "operation_team_members_staff_id_idx" ON "operation_team_members"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "operation_team_members_operation_id_staff_id_role_key" ON "operation_team_members"("operation_id", "staff_id", "role");

-- CreateIndex
CREATE INDEX "operation_status_events_operation_id_created_at_idx" ON "operation_status_events"("operation_id", "created_at");

-- CreateIndex
CREATE INDEX "pricing_plan_versions_plan_id_created_at_idx" ON "pricing_plan_versions"("plan_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pricing_plan_versions_plan_id_version_key" ON "pricing_plan_versions"("plan_id", "version");

-- AddForeignKey
ALTER TABLE "operation_theatres" ADD CONSTRAINT "operation_theatres_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operations" ADD CONSTRAINT "operations_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operations" ADD CONSTRAINT "operations_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operations" ADD CONSTRAINT "operations_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operations" ADD CONSTRAINT "operations_theatre_id_fkey" FOREIGN KEY ("theatre_id") REFERENCES "operation_theatres"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operations" ADD CONSTRAINT "operations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_team_members" ADD CONSTRAINT "operation_team_members_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "operations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_team_members" ADD CONSTRAINT "operation_team_members_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "facility_staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_status_events" ADD CONSTRAINT "operation_status_events_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "operations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_status_events" ADD CONSTRAINT "operation_status_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_plan_versions" ADD CONSTRAINT "pricing_plan_versions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Grandfathering: subscriptions remember the pricing version they were sold under so a
-- published price change never retroactively alters an existing customer's billing.
ALTER TABLE "doctor_subscriptions" ADD COLUMN "pricing_version_id" UUID;
ALTER TABLE "facility_subscriptions" ADD COLUMN "pricing_version_id" UUID;

-- Ward / department links used by the census and theatre screens.
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_current_ward_id_fkey" FOREIGN KEY ("current_ward_id") REFERENCES "wards"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "operations" ADD CONSTRAINT "operations_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "facility_departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "wards" ADD CONSTRAINT "wards_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "facility_departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
