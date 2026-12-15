-- Billing and revenue cycle (blueprint §4, Phase 5).
-- Additive only: new enums and tables. Nothing existing is altered.

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "InvoicePaymentMethod" AS ENUM ('CASH', 'POS', 'BANK_TRANSFER', 'CARD', 'INSURANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('INVOICE_ISSUED', 'PAYMENT_RECEIVED', 'REFUND_ISSUED', 'INVOICE_VOIDED');

-- CreateTable
CREATE TABLE "facility_invoices" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "encounter_id" UUID,
    "invoice_number" TEXT NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'NGN',
    "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "amount_paid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "amount_refunded" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "due_at" TIMESTAMP(3),
    "issued_at" TIMESTAMP(3),
    "issued_by_id" UUID,
    "voided_at" TIMESTAMP(3),
    "voided_by_id" UUID,
    "void_reason" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "facility_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_invoice_lines" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "description" VARCHAR(200) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(14,2) NOT NULL,
    "source_type" VARCHAR(40),
    "source_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facility_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_invoice_payments" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" "InvoicePaymentMethod" NOT NULL,
    "reference" VARCHAR(120),
    "receipt_number" TEXT NOT NULL,
    "idempotency_key" VARCHAR(80),
    "received_by_id" UUID NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facility_invoice_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_invoice_refunds" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "idempotency_key" VARCHAR(80),
    "approved_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facility_invoice_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_ledger_entries" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "entry_type" "LedgerEntryType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "cash_effect" DECIMAL(14,2) NOT NULL,
    "reference_type" VARCHAR(40),
    "reference_id" UUID,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facility_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "facility_invoices_facility_id_invoice_number_key" ON "facility_invoices"("facility_id", "invoice_number");
CREATE INDEX "facility_invoices_facility_id_status_created_at_idx" ON "facility_invoices"("facility_id", "status", "created_at" DESC);
CREATE INDEX "facility_invoices_patient_id_created_at_idx" ON "facility_invoices"("patient_id", "created_at" DESC);
CREATE INDEX "facility_invoice_lines_invoice_id_sort_order_idx" ON "facility_invoice_lines"("invoice_id", "sort_order");
CREATE UNIQUE INDEX "facility_invoice_payments_facility_id_receipt_number_key" ON "facility_invoice_payments"("facility_id", "receipt_number");
CREATE UNIQUE INDEX "facility_invoice_payments_facility_id_idempotency_key_key" ON "facility_invoice_payments"("facility_id", "idempotency_key");
CREATE INDEX "facility_invoice_payments_invoice_id_idx" ON "facility_invoice_payments"("invoice_id");
CREATE UNIQUE INDEX "facility_invoice_refunds_facility_id_idempotency_key_key" ON "facility_invoice_refunds"("facility_id", "idempotency_key");
CREATE INDEX "facility_invoice_refunds_invoice_id_idx" ON "facility_invoice_refunds"("invoice_id");
CREATE INDEX "facility_invoice_refunds_payment_id_idx" ON "facility_invoice_refunds"("payment_id");
CREATE INDEX "facility_ledger_entries_facility_id_created_at_idx" ON "facility_ledger_entries"("facility_id", "created_at" DESC);
CREATE INDEX "facility_ledger_entries_invoice_id_idx" ON "facility_ledger_entries"("invoice_id");

-- AddForeignKey
ALTER TABLE "facility_invoices" ADD CONSTRAINT "facility_invoices_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "lab_staff_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "facility_invoices" ADD CONSTRAINT "facility_invoices_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "facility_invoices" ADD CONSTRAINT "facility_invoices_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "facility_invoice_lines" ADD CONSTRAINT "facility_invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "facility_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "facility_invoice_payments" ADD CONSTRAINT "facility_invoice_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "facility_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "facility_invoice_refunds" ADD CONSTRAINT "facility_invoice_refunds_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "facility_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "facility_invoice_refunds" ADD CONSTRAINT "facility_invoice_refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "facility_invoice_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "facility_ledger_entries" ADD CONSTRAINT "facility_ledger_entries_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "facility_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity rules enforced by the database, not only by application code.
ALTER TABLE "facility_invoices" ADD CONSTRAINT "facility_invoices_amounts_check"
  CHECK ("subtotal" >= 0 AND "discount_total" >= 0 AND "total" >= 0 AND "amount_paid" >= 0 AND "amount_refunded" >= 0
         AND "amount_refunded" <= "amount_paid" AND "total" = "subtotal" - "discount_total");
ALTER TABLE "facility_invoice_lines" ADD CONSTRAINT "facility_invoice_lines_amounts_check"
  CHECK ("quantity" >= 1 AND "unit_price" >= 0 AND "discount" >= 0 AND "discount" <= "quantity" * "unit_price"
         AND "line_total" = "quantity" * "unit_price" - "discount");
ALTER TABLE "facility_invoice_payments" ADD CONSTRAINT "facility_invoice_payments_amount_check" CHECK ("amount" > 0);
ALTER TABLE "facility_invoice_refunds" ADD CONSTRAINT "facility_invoice_refunds_amount_check" CHECK ("amount" > 0);

-- Payments, refunds and the ledger are append-only: corrections are new entries, never edits.
CREATE OR REPLACE FUNCTION billing_block_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'billing records are append-only (% on %)', TG_OP, TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER facility_invoice_payments_append_only BEFORE UPDATE OR DELETE ON "facility_invoice_payments"
  FOR EACH ROW EXECUTE FUNCTION billing_block_change();
CREATE TRIGGER facility_invoice_refunds_append_only BEFORE UPDATE OR DELETE ON "facility_invoice_refunds"
  FOR EACH ROW EXECUTE FUNCTION billing_block_change();
CREATE TRIGGER facility_ledger_entries_append_only BEFORE UPDATE OR DELETE ON "facility_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION billing_block_change();

-- Lines may only change while their invoice is a draft. (Deleting a draft invoice cascades to its lines.)
CREATE OR REPLACE FUNCTION billing_lines_draft_only() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  inv_status "InvoiceStatus";
  inv_id uuid;
BEGIN
  inv_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
  SELECT status INTO inv_status FROM "facility_invoices" WHERE id = inv_id;
  IF inv_status IS NOT NULL AND inv_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'invoice lines are frozen once the invoice is issued' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER facility_invoice_lines_draft_only BEFORE INSERT OR UPDATE OR DELETE ON "facility_invoice_lines"
  FOR EACH ROW EXECUTE FUNCTION billing_lines_draft_only();

-- Facility isolation at the database layer, same policy as the other facility-scoped tables.
ALTER TABLE "facility_invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "facility_invoices" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "facility_invoices" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
ALTER TABLE "facility_invoice_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "facility_invoice_lines" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "facility_invoice_lines" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
ALTER TABLE "facility_invoice_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "facility_invoice_payments" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "facility_invoice_payments" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
ALTER TABLE "facility_invoice_refunds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "facility_invoice_refunds" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "facility_invoice_refunds" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
ALTER TABLE "facility_ledger_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "facility_ledger_entries" FORCE ROW LEVEL SECURITY;
CREATE POLICY facility_isolation ON "facility_ledger_entries" USING (app_facility_visible(facility_id)) WITH CHECK (app_facility_visible(facility_id));
