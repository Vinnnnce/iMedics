import { describe, expect, it } from "vitest";
import { effectivePolicyRevisions, policyAllows, policyRulesSchema, moduleForPath, modulesForPath, isServiceWorkspacePath, PLATFORM_STATES, SERVICE_TYPES, serviceResourceForAccountType, serviceResourceForFacilityType, CENTRAL_PATIENT_RECORD_MODULES } from "./policy";
const context = { accountType: "HOSPITAL", role: "PATIENT", facilityRole: "NURSE", country: "NG", facilityType: "HOSPITAL", facilityId: "10000000-0000-4000-8000-000000000001" };
const rules = (over = {}) => policyRulesSchema.parse(over);
describe("central policy evaluator", () => {
  it("defines the five service workspaces and separate governed services", () => {
    expect(SERVICE_TYPES).toEqual(["INDIVIDUAL_DOCTOR", "HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY", "PATIENT_PORTAL", "CENTRAL_PATIENT_RECORD"]);
  });
  it("maps registration account types to service resources", () => {
    expect(serviceResourceForAccountType("doctor")).toBe("INDIVIDUAL_DOCTOR");
    expect(serviceResourceForAccountType("diagnostic_centre")).toBe("DIAGNOSTIC_CENTRE");
    expect(serviceResourceForAccountType("patient")).toBe("PATIENT_PORTAL");
    expect(serviceResourceForAccountType(null)).toBeNull();
    expect(serviceResourceForFacilityType("HOSPITAL")).toBe("HOSPITAL");
    expect(serviceResourceForFacilityType("UNKNOWN")).toBeNull();
    expect(CENTRAL_PATIENT_RECORD_MODULES).toContain("PRESCRIPTIONS");
  });
  it("supports the service availability state catalogue", () => {
    expect(PLATFORM_STATES).toContain("MAINTENANCE");
    expect(PLATFORM_STATES).toContain("PILOT");
    expect(PLATFORM_STATES).toContain("INVITATION_ONLY");
  });
  it("requires a valid time zone for scheduled policy windows", () => {
    expect(rules({ timezone: "Africa/Lagos" }).timezone).toBe("Africa/Lagos");
    expect(() => rules({ timezone: "Not/A_Timezone" })).toThrow();
  });
  it("keeps maintenance read-only and invitation-only access explicitly scoped", () => {
    expect(policyAllows({ mode: "MAINTENANCE", rules: rules() }, context, "VIEW")).toBe(true);
    expect(policyAllows({ mode: "MAINTENANCE", rules: rules() }, context, "CREATE")).toBe(false);
    expect(policyAllows({ mode: "INVITATION_ONLY", rules: rules() }, context, "CREATE")).toBe(false);
    expect(policyAllows({ mode: "INVITATION_ONLY", rules: rules({ roles: ["PATIENT"] }) }, context, "CREATE")).toBe(true);
  });
  it("fails closed for malformed policies", () => expect(policyAllows({ mode: "RESTRICTED", rules: { countries: [7] } }, context, "VIEW")).toBe(false));
  it("stops new use when disabled while preserving read-only history, including for platform admins", () => {
    const policy = { mode: "DISABLED", rules: rules() };
    for (const action of ["CREATE", "EDIT", "SIGN", "APPROVE"]) expect(policyAllows(policy, context, action)).toBe(false);
    for (const action of ["VIEW", "DOWNLOAD", "PRINT"]) expect(policyAllows(policy, context, action)).toBe(true);
    expect(policyAllows(policy, { ...context, role: "ADMIN" }, "CREATE")).toBe(false);
  });
  it("scopes a restriction to the chosen tenant without affecting other facilities", () => {
    const policy = { mode: "DISABLED", rules: rules({ facilityIds: [context.facilityId] }) };
    expect(policyAllows(policy, context, "CREATE")).toBe(false);
    expect(policyAllows(policy, { ...context, facilityId: "20000000-0000-4000-8000-000000000002" }, "CREATE")).toBe(true);
  });
  it("targets account and facility types", () => {
    expect(policyAllows({ mode: "DISABLED", rules: rules({ accountTypes: ["PATIENT"] }) }, context, "CREATE")).toBe(true);
    expect(policyAllows({ mode: "DISABLED", rules: rules({ facilityTypes: ["HOSPITAL"] }) }, context, "CREATE")).toBe(false);
  });
  it.each(["CREATE", "EDIT", "SIGN", "APPROVE"])("read only blocks %s", (action) => expect(policyAllows({ mode: "READ_ONLY", rules: rules() }, context, action)).toBe(false));
  it.each(["VIEW", "DOWNLOAD", "PRINT"])("read only permits %s", (action) => expect(policyAllows({ mode: "READ_ONLY", rules: rules() }, context, action)).toBe(true));
  it("keeps clinical signing and document download restrictions independent", () => {
    const p = { mode: "RESTRICTED", rules: rules({ deniedActions: ["SIGN", "DOWNLOAD", "PRINT"] }) };
    expect(policyAllows(p, context, "VIEW")).toBe(true);
    for (const action of ["SIGN", "DOWNLOAD", "PRINT"]) expect(policyAllows(p, context, action)).toBe(false);
  });
  it("activates scheduled restrictions only within the effective window", () => {
    const p = { mode: "RESTRICTED", rules: rules({ startsAt: "2026-01-01T00:00:00Z", endsAt: "2026-02-01T00:00:00Z", deniedActions: ["VIEW"] }) };
    expect(policyAllows(p, context, "VIEW", new Date("2025-12-31"))).toBe(true);
    expect(policyAllows(p, context, "VIEW", new Date("2026-01-01"))).toBe(false);
    expect(policyAllows(p, context, "VIEW", new Date("2026-02-01"))).toBe(true);
    expect(policyAllows(p, context, "VIEW", new Date("2026-01-15"))).toBe(false);
  });
  it("uses the previous applicable revision outside a scheduled revision's window", () => {
    const revisions = [
      { key: "patients", revision: 1, mode: "DISABLED", rules: rules() },
      { key: "patients", revision: 2, mode: "ENABLED", rules: rules({ startsAt: "2026-01-01T00:00:00Z", endsAt: "2026-02-01T00:00:00Z" }) },
    ];
    expect(effectivePolicyRevisions(revisions, new Date("2025-12-31"))[0].revision).toBe(1);
    expect(effectivePolicyRevisions(revisions, new Date("2026-01-15"))[0].revision).toBe(2);
    expect(effectivePolicyRevisions(revisions, new Date("2026-02-01"))[0].revision).toBe(1);
  });
  it("does not bypass malformed newer revisions", () => {
    const revisions = [
      { key: "patients", revision: 1, mode: "ENABLED", rules: rules() },
      { key: "patients", revision: 2, mode: "DISABLED", rules: { countries: [7] } },
    ];
    const [selected] = effectivePolicyRevisions(revisions);
    expect(selected.revision).toBe(2);
    expect(policyAllows(selected, context, "VIEW")).toBe(false);
  });
  it("does not manufacture a subscription entitlement", () => expect(policyAllows({ mode: "RESTRICTED", rules: rules({ subscriptionPlans: [context.facilityId] }) }, context, "VIEW")).toBe(false));
  it("allows specifically authorized facility roles but denies other roles", () => {
    const p = { mode: "RESTRICTED", rules: rules({ roles: ["NURSE"] }) };
    expect(policyAllows(p, context, "VIEW")).toBe(true);
    expect(policyAllows(p, { ...context, facilityRole: "ACCOUNTANT" }, "VIEW")).toBe(false);
  });
  it("restricts by jurisdiction", () => expect(policyAllows({ mode: "RESTRICTED", rules: rules({ countries: ["DE"] }) }, context, "VIEW")).toBe(false));
  it.each([
    ["/api/facility/his/medication-orders", "PRESCRIPTIONS"],
    ["/api/facility/diagnostic-reports/123/action", "DIAGNOSTICS"],
    ["/api/patient/clinical-documents/123/pdf", "CLINICAL_DOCUMENTS"],
    ["/api/patient/documents/123", "CLINICAL_DOCUMENTS"],
    ["/api/workspace/documents?id=123", "CLINICAL_DOCUMENTS"],
    ["/api/files/123", "LABORATORY"],
    ["/lab/clinical-documents/templates", "DOCUMENT_TEMPLATES"],
    ["/lab/organization?facilityId=x", "DEPARTMENTS"],
    ["/api/admin/control", null],
    ["/doctor/patients", "PATIENTS"],
    ["/api/facility/his/registration", "PATIENTS"],
    ["/api/facility/his/billing/invoices", "BILLING"],
    ["/api/investigations/orders", "DIAGNOSTICS"],
    ["/api/conversations/123/messages", "TELEMEDICINE"],
    ["/api/facility/his/ai/nursing", "NURSING"],
    ["/api/doctors/me/services", null],
  ])("maps %s to its centrally controlled module", (path, module) => expect(moduleForPath(path)).toBe(module));
  it("intersects policies for workflows shared between modules", () => {
    expect(modulesForPath("/api/facility/his/ai/nursing")).toEqual(expect.arrayContaining(["AI", "NURSING"]));
    expect(modulesForPath("/api/investigations/ai-assist")).toEqual(expect.arrayContaining(["AI", "DIAGNOSTICS"]));
    expect(modulesForPath("/api/investigations/orders")).toEqual(expect.arrayContaining(["LABORATORY", "DIAGNOSTICS"]));
    expect(modulesForPath("/api/patients/123/history/456/ai")).toEqual(expect.arrayContaining(["AI", "PATIENTS"]));
    expect(modulesForPath("/api/facility/organization")).toEqual(expect.arrayContaining(["STAFF", "DEPARTMENTS"]));
  });
  it.each([
    ["/api/facility/his/admissions", true],
    ["/doctor/schedule", true],
    ["/api/patient/reminders", true],
    ["/super-admin/modules", false],
    ["/api/admin/control", false],
  ])("recognizes service workspace path %s", (path, expected) => expect(isServiceWorkspacePath(path)).toBe(expected));
});
