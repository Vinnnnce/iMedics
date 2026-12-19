import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Structural guard (blueprint §10, FR-002): every table that carries a facility id must have forced row-level
 * security with the facility policy, OR be listed below with the reason it is deliberately open.
 * A new facility table that does neither fails this test, so isolation cannot be forgotten by accident.
 * Skipped unless HIS_TEST_DATABASE_URL points at a migrated database.
 */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const OPEN_BY_DESIGN: Record<string, string> = {
  // Public directory and marketplace data: read by people who are not staff of the facility.
  facility_accreditations: "public directory profile",
  facility_branches: "public directory profile",
  facility_reviews: "public ratings shown on the directory",
  facility_services: "public service catalogue and booking",
  facility_websites: "public facility website content",
  facility_departments: "organisation hierarchy resolved before a facility context exists",
  organization_positions: "organisation hierarchy resolved before a facility context exists",
  // Membership and access resolution, which must work before the facility context is known.
  facility_staff: "membership lookup that establishes the facility context",
  staff_patient_access: "access grants resolved across facilities",
  staff_appointments: "staff scheduling resolved with membership",
  facility_subscriptions: "billing and entitlement checks across facilities",
  provider_subaccounts: "payment provider routing",
  commission_rules: "platform commission configuration",
  facility_sequences: "number allocation, always keyed by facility inside the allocator",
  // Cross-facility by nature.
  facility_referrals: "a referral is visible to the sending and the receiving facility",
  document_facility_shares: "a share is visible to the patient's chosen facility and the issuer",
  e_prescription_outbox: "delivery to another facility's pharmacy",
  facility_investigations: "shared investigation catalogue",
  investigation_analytes: "shared analyte catalogue",
  clinical_document_templates: "templates shared across facilities",
  facility_document_templates: "templates shared across facilities",
  pacs_endpoints: "imaging endpoints resolved across facilities",
  // Platform-level records.
  audit_logs: "platform audit trail, append-only and read by platform and facility auditors",
  control_audit_events: "platform control audit",
  break_glass_access: "emergency access crosses facilities by definition and is reviewed centrally",
  ai_usage_logs: "platform AI governance log",
};

describe.skipIf(!url)("row-level security coverage", () => {
  let prisma: PrismaClient;
  let rows: { table: string; rls: boolean; forced: boolean; policy: boolean }[];

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    rows = await prisma.$queryRaw`
      SELECT c.relname AS "table", c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
             EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname AND p.policyname = 'facility_isolation') AS policy
      FROM pg_class c
      JOIN information_schema.columns col ON col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'facility_id'
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
      ORDER BY 1`;
  }, 60_000);
  afterAll(async () => { await prisma?.$disconnect(); });

  it("finds the facility tables", () => expect(rows.length).toBeGreaterThan(60));

  it("every facility table is isolated, or deliberately open with a stated reason", () => {
    const unexplained = rows.filter((r) => !(r.rls && r.forced && r.policy) && !(r.table in OPEN_BY_DESIGN)).map((r) => r.table);
    expect(unexplained).toEqual([]);
  });

  it("the exemption list cannot rot: every entry is a real facility table that is really open", () => {
    const byName = new Map(rows.map((r) => [r.table, r]));
    for (const table of Object.keys(OPEN_BY_DESIGN)) {
      const r = byName.get(table);
      expect(r, `${table} is not a facility table any more`).toBeDefined();
      expect(r!.rls && r!.forced && r!.policy, `${table} now has RLS; remove it from the list`).toBe(false);
    }
  });

  it("clinical records, orders, billing, dispensing and consent tables are all isolated", () => {
    for (const t of ["encounters", "clinical_documents", "facility_invoices", "facility_ledger_entries", "prescription_fulfilments", "prescription_dispenses", "patient_duplicate_reviews", "patient_data_requests", "patient_consent_records", "icu_observations", "nurse_shifts", "pharmacy_stock_batches"]) {
      const r = rows.find((x) => x.table === t);
      expect(r, t).toBeDefined();
      expect(r!.rls && r!.forced && r!.policy, t).toBe(true);
    }
  });
});
