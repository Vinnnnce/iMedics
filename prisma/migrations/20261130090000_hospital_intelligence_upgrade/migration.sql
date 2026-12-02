-- Advanced hospital intelligence upgrade: additive tables, constraints and append-only ledgers.
-- Rollback: drop the tables created here (reverse order) and the added columns; no existing data is altered.

CREATE TABLE "bed_events" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "bed_id" UUID NOT NULL,
  "admission_id" UUID,
  "action" VARCHAR(30) NOT NULL,
  "from_status" VARCHAR(20),
  "to_status" VARCHAR(20) NOT NULL,
  "reason" VARCHAR(300),
  "actor_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bed_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "nurse_shifts" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "staff_id" UUID NOT NULL,
  "ward_id" UUID,
  "icu_unit_id" UUID,
  "kind" VARCHAR(20) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
  "starts_at" TIMESTAMP(3) NOT NULL,
  "ends_at" TIMESTAMP(3) NOT NULL,
  "supervisor_id" UUID,
  "notes" VARCHAR(500),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "nurse_shifts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "nurse_assignments" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "admission_id" UUID NOT NULL,
  "bed_id" UUID,
  "nurse_id" UUID NOT NULL,
  "acuity" INTEGER,
  "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "reason" VARCHAR(300),
  "assigned_by_id" UUID NOT NULL,
  "starts_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMP(3),
  CONSTRAINT "nurse_assignments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "staffing_policies" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "ward_id" UUID NOT NULL,
  "max_patients_per_nurse" INTEGER NOT NULL,
  "min_nurses_per_shift" INTEGER NOT NULL DEFAULT 1,
  "high_acuity_threshold" INTEGER,
  "max_high_acuity_per_nurse" INTEGER,
  "approved_by_id" UUID NOT NULL,
  "approved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staffing_policies_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "partner_organisations" (
  "id" UUID NOT NULL,
  "hospital_id" UUID NOT NULL,
  "linked_facility_id" UUID,
  "name" VARCHAR(160) NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "relationship" VARCHAR(30) NOT NULL DEFAULT 'REFERRAL_PARTNER',
  "branch_name" VARCHAR(120),
  "contact_name" VARCHAR(120),
  "contact_email" VARCHAR(200),
  "contact_phone" VARCHAR(40),
  "operating_status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  "service_catalogue" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "referral_rules" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "escalation_contacts" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "archived_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "partner_organisations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "provider_connections" (
  "id" UUID NOT NULL,
  "hospital_id" UUID NOT NULL,
  "partner_id" UUID NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'INVITED',
  "invite_email" VARCHAR(200) NOT NULL,
  "invite_token_hash" TEXT,
  "invite_expires_at" TIMESTAMP(3),
  "invited_by_id" UUID NOT NULL,
  "accepted_by_id" UUID,
  "accepted_at" TIMESTAMP(3),
  "terms_version" VARCHAR(40),
  "scopes" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "integration_mode" VARCHAR(10) NOT NULL DEFAULT 'MANUAL',
  "webhook_url" VARCHAR(500),
  "webhook_secret_enc" TEXT,
  "contract" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status_reason" VARCHAR(300),
  "status_changed_at" TIMESTAMP(3),
  "status_changed_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "provider_connections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "provider_messages" (
  "id" UUID NOT NULL,
  "connection_id" UUID NOT NULL,
  "direction" VARCHAR(8) NOT NULL,
  "event_type" VARCHAR(60) NOT NULL,
  "subject_type" VARCHAR(40),
  "subject_id" UUID,
  "payload" JSONB NOT NULL,
  "idempotency_key" VARCHAR(120) NOT NULL,
  "status" VARCHAR(14) NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMP(3),
  "last_error" VARCHAR(300),
  "acknowledged_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "provider_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pacs_endpoints" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "qido_base_url" VARCHAR(500) NOT NULL,
  "wado_base_url" VARCHAR(500) NOT NULL,
  "stow_base_url" VARCHAR(500),
  "auth_secret_ref" VARCHAR(80),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pacs_endpoints_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "diagnostic_studies" (
  "id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "performing_facility_id" UUID NOT NULL,
  "ordering_facility_id" UUID,
  "encounter_id" UUID,
  "report_id" UUID,
  "endpoint_id" UUID,
  "study_instance_uid" VARCHAR(64) NOT NULL,
  "accession_number" VARCHAR(64),
  "modality" VARCHAR(16) NOT NULL,
  "body_part" VARCHAR(64),
  "description" VARCHAR(200),
  "study_date" TIMESTAMP(3),
  "source" VARCHAR(12) NOT NULL DEFAULT 'UPLOAD',
  "fidelity" VARCHAR(10) NOT NULL DEFAULT 'ORIGINAL',
  "patient_match" VARCHAR(12) NOT NULL DEFAULT 'VERIFIED',
  "status" VARCHAR(14) NOT NULL DEFAULT 'AVAILABLE',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "diagnostic_studies_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "diagnostic_series" (
  "id" UUID NOT NULL,
  "study_id" UUID NOT NULL,
  "series_instance_uid" VARCHAR(64) NOT NULL,
  "modality" VARCHAR(16) NOT NULL,
  "description" VARCHAR(200),
  "series_number" INTEGER,
  CONSTRAINT "diagnostic_series_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "diagnostic_instances" (
  "id" UUID NOT NULL,
  "series_id" UUID NOT NULL,
  "sop_instance_uid" VARCHAR(64) NOT NULL,
  "instance_number" INTEGER,
  "frames" INTEGER NOT NULL DEFAULT 1,
  "rows" INTEGER,
  "columns" INTEGER,
  "transfer_syntax" VARCHAR(64),
  "mime_type" VARCHAR(80) NOT NULL,
  "storage_key" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "sha256" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "diagnostic_instances_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "study_shares" (
  "id" UUID NOT NULL,
  "study_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "recipient" VARCHAR(200) NOT NULL,
  "purpose" VARCHAR(300),
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "max_views" INTEGER,
  "view_count" INTEGER NOT NULL DEFAULT 0,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "study_shares_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "study_access_logs" (
  "id" UUID NOT NULL,
  "study_id" UUID NOT NULL,
  "actor_id" UUID,
  "share_id" UUID,
  "action" VARCHAR(20) NOT NULL,
  "detail" VARCHAR(300),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "study_access_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pharmacy_products" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "generic_name" VARCHAR(160) NOT NULL,
  "brand_name" VARCHAR(160),
  "active_ingredient" VARCHAR(160),
  "strength" VARCHAR(60),
  "dosage_form" VARCHAR(60),
  "route" VARCHAR(40),
  "pack_size" VARCHAR(60),
  "manufacturer" VARCHAR(120),
  "gtin" VARCHAR(20),
  "regulatory_id" VARCHAR(60),
  "storage" VARCHAR(120),
  "controlled" BOOLEAN NOT NULL DEFAULT false,
  "formulary_status" VARCHAR(16) NOT NULL DEFAULT 'FORMULARY',
  "min_stock" INTEGER,
  "max_stock" INTEGER,
  "reorder_point" INTEGER,
  "safety_stock" INTEGER,
  "lead_time_days" INTEGER,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "pharmacy_products_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "stock_locations" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "kind" VARCHAR(16) NOT NULL,
  "code" VARCHAR(40),
  "ward_id" UUID,
  "parent_id" UUID,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stock_locations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "inventory_transactions" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "batch_id" UUID NOT NULL,
  "product_id" UUID,
  "kind" VARCHAR(16) NOT NULL,
  "quantity_delta" INTEGER NOT NULL,
  "balance_after" INTEGER NOT NULL,
  "reason" VARCHAR(300),
  "source_location_id" UUID,
  "dest_location_id" UUID,
  "purchase_order_id" UUID,
  "prescription_id" UUID,
  "exception_approved_by_id" UUID,
  "actor_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_transactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "inventory_ai_settings" (
  "facility_id" UUID NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "service_level" DOUBLE PRECISION NOT NULL DEFAULT 0.95,
  "expiry_window_days" INTEGER NOT NULL DEFAULT 90,
  "anomaly_z_score" DOUBLE PRECISION NOT NULL DEFAULT 3,
  "updated_by_id" UUID,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_ai_settings_pkey" PRIMARY KEY ("facility_id")
);

CREATE TABLE "inventory_recommendations" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "subject_key" VARCHAR(200) NOT NULL,
  "summary" VARCHAR(400) NOT NULL,
  "payload" JSONB NOT NULL,
  "model_version" VARCHAR(40) NOT NULL,
  "status" VARCHAR(12) NOT NULL DEFAULT 'PROPOSED',
  "decided_by_id" UUID,
  "decided_at" TIMESTAMP(3),
  "decision_reason" VARCHAR(400),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_recommendations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "icu_units" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "parent_id" UUID,
  "name" VARCHAR(120) NOT NULL,
  "code" VARCHAR(40),
  "specialty" VARCHAR(40),
  "status" VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
  "lead_staff_id" UUID,
  "location" VARCHAR(160),
  "capacity" INTEGER,
  "policies" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "escalation_contacts" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "icu_units_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "icu_admissions" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  "admission_id" UUID NOT NULL,
  "bed_id" UUID,
  "attending_id" UUID,
  "status" VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  "admitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMP(3),
  "assessment" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "problem_list" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "carePlan" TEXT,
  "disposition" VARCHAR(300),
  "admitted_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "icu_admissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "icu_care_team" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  "icu_admission_id" UUID,
  "staff_id" UUID NOT NULL,
  "role" VARCHAR(28) NOT NULL,
  "responsibility" VARCHAR(20),
  "on_call" BOOLEAN NOT NULL DEFAULT false,
  "starts_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ends_at" TIMESTAMP(3),
  "assigned_by_id" UUID NOT NULL,
  CONSTRAINT "icu_care_team_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "icu_observations" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "icu_admission_id" UUID NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recorded_by_id" UUID NOT NULL,
  "values" JSONB NOT NULL,
  "note" VARCHAR(2000),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "icu_observations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "icu_alert_rules" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "unit_id" UUID,
  "name" VARCHAR(120) NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "parameter" VARCHAR(40) NOT NULL,
  "comparator" VARCHAR(4) NOT NULL,
  "threshold" DOUBLE PRECISION NOT NULL,
  "secondary" DOUBLE PRECISION,
  "window_minutes" INTEGER,
  "severity" VARCHAR(10) NOT NULL,
  "status" VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "escalate_after_minutes" INTEGER,
  "snooze_minutes" INTEGER,
  "route_role" VARCHAR(28),
  "rationale" VARCHAR(500),
  "approved_by_id" UUID,
  "approved_at" TIMESTAMP(3),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "icu_alert_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "icu_alerts" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "icu_admission_id" UUID NOT NULL,
  "rule_id" UUID,
  "rule_version" INTEGER,
  "source" VARCHAR(12) NOT NULL DEFAULT 'RULE',
  "severity" VARCHAR(10) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "inputs" JSONB NOT NULL,
  "status" VARCHAR(14) NOT NULL DEFAULT 'OPEN',
  "snoozed_until" TIMESTAMP(3),
  "ack_by_id" UUID,
  "ack_at" TIMESTAMP(3),
  "resolution" VARCHAR(300),
  "dedupe_key" VARCHAR(160) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "icu_alerts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "icu_equipment" (
  "id" UUID NOT NULL,
  "facility_id" UUID NOT NULL,
  "unit_id" UUID,
  "kind" VARCHAR(24) NOT NULL,
  "asset_tag" VARCHAR(60) NOT NULL,
  "model" VARCHAR(120),
  "status" VARCHAR(16) NOT NULL DEFAULT 'AVAILABLE',
  "assigned_admission_id" UUID,
  "next_maintenance_at" TIMESTAMP(3),
  "last_maintenance_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "icu_equipment_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "facility_departments" ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "archived_at" TIMESTAMP(3);

-- Additive columns on existing tables (all nullable or defaulted; no data is changed).
ALTER TABLE "wards"
  ADD COLUMN "icu_unit_id" UUID, ADD COLUMN "ward_type" VARCHAR(40), ADD COLUMN "specialty" VARCHAR(60),
  ADD COLUMN "location" VARCHAR(160), ADD COLUMN "isolation_capable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "capacity" INTEGER, ADD COLUMN "status" VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "min_age" INTEGER, ADD COLUMN "max_age" INTEGER, ADD COLUMN "responsible_staff_id" UUID;
ALTER TABLE "beds"
  ADD COLUMN "bed_class" VARCHAR(30), ADD COLUMN "room" VARCHAR(40),
  ADD COLUMN "capabilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], ADD COLUMN "accessible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "pharmacy_stock_batches"
  ADD COLUMN "product_id" UUID, ADD COLUMN "location_id" UUID,
  ADD COLUMN "quarantined" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "recalled" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "bed_events_facility_id_created_at_idx" ON "bed_events"("facility_id", "created_at" DESC);
CREATE INDEX "bed_events_bed_id_created_at_idx" ON "bed_events"("bed_id", "created_at" DESC);
CREATE INDEX "nurse_shifts_facility_id_starts_at_idx" ON "nurse_shifts"("facility_id", "starts_at");
CREATE INDEX "nurse_shifts_staff_id_starts_at_idx" ON "nurse_shifts"("staff_id", "starts_at");
CREATE INDEX "nurse_shifts_ward_id_starts_at_idx" ON "nurse_shifts"("ward_id", "starts_at");
CREATE UNIQUE INDEX "nurse_assignments_active_unique" ON "nurse_assignments"("shift_id", "admission_id") WHERE (status = 'ACTIVE');
CREATE INDEX "nurse_assignments_facility_id_status_idx" ON "nurse_assignments"("facility_id", "status");
CREATE INDEX "nurse_assignments_nurse_id_status_idx" ON "nurse_assignments"("nurse_id", "status");
CREATE INDEX "staffing_policies_facility_id_idx" ON "staffing_policies"("facility_id");
CREATE UNIQUE INDEX "staffing_policies_ward_id_key" ON "staffing_policies"("ward_id");
CREATE INDEX "partner_organisations_hospital_id_kind_idx" ON "partner_organisations"("hospital_id", "kind");
CREATE INDEX "partner_organisations_linked_facility_id_idx" ON "partner_organisations"("linked_facility_id");
CREATE UNIQUE INDEX "provider_connections_hospital_id_partner_id_key" ON "provider_connections"("hospital_id", "partner_id");
CREATE INDEX "provider_connections_hospital_id_status_idx" ON "provider_connections"("hospital_id", "status");
CREATE UNIQUE INDEX "provider_connections_invite_token_hash_key" ON "provider_connections"("invite_token_hash");
CREATE UNIQUE INDEX "provider_messages_connection_id_direction_idempotency_key_key" ON "provider_messages"("connection_id", "direction", "idempotency_key");
CREATE INDEX "provider_messages_status_next_attempt_at_idx" ON "provider_messages"("status", "next_attempt_at");
CREATE UNIQUE INDEX "pacs_endpoints_facility_id_name_key" ON "pacs_endpoints"("facility_id", "name");
CREATE UNIQUE INDEX "diagnostic_studies_facility_study_uid_key" ON "diagnostic_studies"("performing_facility_id", "study_instance_uid");
CREATE INDEX "diagnostic_studies_patient_id_study_date_idx" ON "diagnostic_studies"("patient_id", "study_date" DESC);
CREATE INDEX "diagnostic_studies_accession_number_idx" ON "diagnostic_studies"("accession_number");
CREATE UNIQUE INDEX "diagnostic_series_study_id_series_instance_uid_key" ON "diagnostic_series"("study_id", "series_instance_uid");
CREATE UNIQUE INDEX "diagnostic_instances_series_id_sop_instance_uid_key" ON "diagnostic_instances"("series_id", "sop_instance_uid");
CREATE UNIQUE INDEX "diagnostic_instances_storage_key_key" ON "diagnostic_instances"("storage_key");
CREATE INDEX "study_shares_study_id_idx" ON "study_shares"("study_id");
CREATE UNIQUE INDEX "study_shares_token_hash_key" ON "study_shares"("token_hash");
CREATE INDEX "study_access_logs_study_id_created_at_idx" ON "study_access_logs"("study_id", "created_at" DESC);
CREATE UNIQUE INDEX "pharmacy_products_identity_key" ON "pharmacy_products"("facility_id", "generic_name", "strength", "dosage_form", "brand_name");
CREATE INDEX "pharmacy_products_facility_id_active_idx" ON "pharmacy_products"("facility_id", "active");
CREATE UNIQUE INDEX "stock_locations_facility_id_name_key" ON "stock_locations"("facility_id", "name");
CREATE INDEX "inventory_transactions_facility_id_created_at_idx" ON "inventory_transactions"("facility_id", "created_at" DESC);
CREATE INDEX "inventory_transactions_batch_id_created_at_idx" ON "inventory_transactions"("batch_id", "created_at");
CREATE INDEX "inventory_transactions_product_id_created_at_idx" ON "inventory_transactions"("product_id", "created_at");
CREATE INDEX "inventory_recommendations_facility_id_status_created_at_idx" ON "inventory_recommendations"("facility_id", "status", "created_at" DESC);
CREATE UNIQUE INDEX "icu_units_facility_id_name_key" ON "icu_units"("facility_id", "name");
CREATE INDEX "icu_units_facility_id_parent_id_idx" ON "icu_units"("facility_id", "parent_id");
CREATE UNIQUE INDEX "icu_admissions_active_unique" ON "icu_admissions"("admission_id") WHERE (status = 'ACTIVE');
CREATE INDEX "icu_admissions_facility_id_unit_id_status_idx" ON "icu_admissions"("facility_id", "unit_id", "status");
CREATE INDEX "icu_care_team_facility_id_unit_id_ends_at_idx" ON "icu_care_team"("facility_id", "unit_id", "ends_at");
CREATE INDEX "icu_care_team_icu_admission_id_idx" ON "icu_care_team"("icu_admission_id");
CREATE INDEX "icu_observations_icu_admission_id_kind_recorded_at_idx" ON "icu_observations"("icu_admission_id", "kind", "recorded_at" DESC);
CREATE INDEX "icu_observations_facility_id_recorded_at_idx" ON "icu_observations"("facility_id", "recorded_at" DESC);
CREATE INDEX "icu_alert_rules_facility_id_status_idx" ON "icu_alert_rules"("facility_id", "status");
CREATE INDEX "icu_alerts_facility_id_status_severity_idx" ON "icu_alerts"("facility_id", "status", "severity");
CREATE INDEX "icu_alerts_icu_admission_id_created_at_idx" ON "icu_alerts"("icu_admission_id", "created_at" DESC);
CREATE UNIQUE INDEX "icu_equipment_facility_id_asset_tag_key" ON "icu_equipment"("facility_id", "asset_tag");

ALTER TABLE "bed_events" ADD CONSTRAINT "bed_events_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bed_events" ADD CONSTRAINT "bed_events_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "nurse_shifts" ADD CONSTRAINT "nurse_shifts_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "nurse_shifts" ADD CONSTRAINT "nurse_shifts_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "facility_staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "nurse_shifts" ADD CONSTRAINT "nurse_shifts_ward_id_fkey" FOREIGN KEY ("ward_id") REFERENCES "wards"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "nurse_shifts" ADD CONSTRAINT "nurse_shifts_icu_unit_id_fkey" FOREIGN KEY ("icu_unit_id") REFERENCES "icu_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "nurse_assignments" ADD CONSTRAINT "nurse_assignments_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "nurse_assignments" ADD CONSTRAINT "nurse_assignments_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "nurse_shifts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "nurse_assignments" ADD CONSTRAINT "nurse_assignments_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "nurse_assignments" ADD CONSTRAINT "nurse_assignments_nurse_id_fkey" FOREIGN KEY ("nurse_id") REFERENCES "facility_staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staffing_policies" ADD CONSTRAINT "staffing_policies_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staffing_policies" ADD CONSTRAINT "staffing_policies_ward_id_fkey" FOREIGN KEY ("ward_id") REFERENCES "wards"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "partner_organisations" ADD CONSTRAINT "partner_organisations_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "partner_organisations" ADD CONSTRAINT "partner_organisations_linked_facility_id_fkey" FOREIGN KEY ("linked_facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "provider_connections" ADD CONSTRAINT "provider_connections_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "provider_connections" ADD CONSTRAINT "provider_connections_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partner_organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "provider_messages" ADD CONSTRAINT "provider_messages_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "provider_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pacs_endpoints" ADD CONSTRAINT "pacs_endpoints_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "diagnostic_studies" ADD CONSTRAINT "diagnostic_studies_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "diagnostic_studies" ADD CONSTRAINT "diagnostic_studies_performing_facility_id_fkey" FOREIGN KEY ("performing_facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "diagnostic_studies" ADD CONSTRAINT "diagnostic_studies_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "pacs_endpoints"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "diagnostic_series" ADD CONSTRAINT "diagnostic_series_study_id_fkey" FOREIGN KEY ("study_id") REFERENCES "diagnostic_studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "diagnostic_instances" ADD CONSTRAINT "diagnostic_instances_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "diagnostic_series"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "study_shares" ADD CONSTRAINT "study_shares_study_id_fkey" FOREIGN KEY ("study_id") REFERENCES "diagnostic_studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "study_access_logs" ADD CONSTRAINT "study_access_logs_study_id_fkey" FOREIGN KEY ("study_id") REFERENCES "diagnostic_studies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pharmacy_products" ADD CONSTRAINT "pharmacy_products_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_locations" ADD CONSTRAINT "stock_locations_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_locations" ADD CONSTRAINT "stock_locations_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "stock_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pharmacy_stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "pharmacy_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inventory_ai_settings" ADD CONSTRAINT "inventory_ai_settings_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory_recommendations" ADD CONSTRAINT "inventory_recommendations_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_units" ADD CONSTRAINT "icu_units_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_units" ADD CONSTRAINT "icu_units_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "icu_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icu_admissions" ADD CONSTRAINT "icu_admissions_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_admissions" ADD CONSTRAINT "icu_admissions_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "icu_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icu_admissions" ADD CONSTRAINT "icu_admissions_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "admissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icu_care_team" ADD CONSTRAINT "icu_care_team_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_care_team" ADD CONSTRAINT "icu_care_team_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "icu_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_care_team" ADD CONSTRAINT "icu_care_team_icu_admission_id_fkey" FOREIGN KEY ("icu_admission_id") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_care_team" ADD CONSTRAINT "icu_care_team_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "facility_staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_observations" ADD CONSTRAINT "icu_observations_icu_admission_id_fkey" FOREIGN KEY ("icu_admission_id") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_alert_rules" ADD CONSTRAINT "icu_alert_rules_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_alert_rules" ADD CONSTRAINT "icu_alert_rules_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "icu_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_alerts" ADD CONSTRAINT "icu_alerts_icu_admission_id_fkey" FOREIGN KEY ("icu_admission_id") REFERENCES "icu_admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_alerts" ADD CONSTRAINT "icu_alerts_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "icu_alert_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "icu_equipment" ADD CONSTRAINT "icu_equipment_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "icu_equipment" ADD CONSTRAINT "icu_equipment_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "icu_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "wards" ADD CONSTRAINT "wards_icu_unit_id_fkey" FOREIGN KEY ("icu_unit_id") REFERENCES "icu_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "pharmacy_stock_batches" ADD CONSTRAINT "pharmacy_stock_batches_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "pharmacy_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "pharmacy_stock_batches" ADD CONSTRAINT "pharmacy_stock_batches_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The stock ledger and the bed/study/ICU audit trails are append-only: corrections are new rows, never edits.
CREATE OR REPLACE FUNCTION reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only (% rejected)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'integrity_constraint_violation'; END $$;
CREATE TRIGGER inventory_transactions_append_only BEFORE UPDATE OR DELETE ON "inventory_transactions" FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER bed_events_append_only BEFORE UPDATE OR DELETE ON "bed_events" FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER study_access_logs_append_only BEFORE UPDATE OR DELETE ON "study_access_logs" FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();

-- Stock can never go negative and a ledger row must carry a non-zero movement.
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_balance_nonneg" CHECK ("balance_after" >= 0);
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_delta_nonzero" CHECK ("quantity_delta" <> 0 OR "kind" IN ('COUNT', 'TRANSFER_OUT', 'TRANSFER_IN', 'QUARANTINE', 'RELEASE', 'RECALL'));
ALTER TABLE "pharmacy_stock_batches" ADD CONSTRAINT "pharmacy_stock_batches_quantity_nonneg" CHECK ("quantity" >= 0);

-- A shift ends after it starts; a nurse cannot hold two overlapping non-cancelled shifts.
ALTER TABLE "nurse_shifts" ADD CONSTRAINT "nurse_shifts_time_order" CHECK ("ends_at" > "starts_at");
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "nurse_shifts" ADD CONSTRAINT "nurse_shifts_no_overlap"
  EXCLUDE USING gist ("staff_id" WITH =, tsrange("starts_at", "ends_at") WITH &&) WHERE ("status" <> 'CANCELLED');

-- Departments of one hospital only: an ICU sub-unit must share its parent's facility.
CREATE OR REPLACE FUNCTION icu_unit_same_facility() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."parent_id" IS NOT NULL AND (SELECT "facility_id" FROM "icu_units" WHERE "id" = NEW."parent_id") IS DISTINCT FROM NEW."facility_id" THEN
    RAISE EXCEPTION 'ICU sub-unit must belong to the same facility as its parent';
  END IF; RETURN NEW; END $$;
CREATE TRIGGER icu_units_same_facility BEFORE INSERT OR UPDATE OF "parent_id","facility_id" ON "icu_units" FOR EACH ROW EXECUTE FUNCTION icu_unit_same_facility();
