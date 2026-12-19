import { describe, expect, it } from "vitest";
import { policyRulesSchema } from "./policy";
import { platformPolicyNotificationBody, platformPolicyUserWhere } from "./targeting";

describe("platform policy target filters", () => {
  it("applies the same account, role, country, facility, and plan scope to impact queries", () => {
    const where = platformPolicyUserWhere(policyRulesSchema.parse({
      accountTypes: ["HOSPITAL"],
      roles: ["PATIENT", "NURSE"],
      countries: ["NG"],
      facilityIds: ["10000000-0000-4000-8000-000000000001"],
      facilityTypes: ["HOSPITAL"],
      subscriptionPlans: ["20000000-0000-4000-8000-000000000002"],
    }));

    expect(where).toMatchObject({
      deletedAt: null,
      accountType: { in: ["HOSPITAL"] },
      country: { in: ["NG"] },
      facilityStaffMembers: {
        some: {
          status: "ACTIVE",
          facilityId: { in: ["10000000-0000-4000-8000-000000000001"] },
          facility: { kind: { in: ["HOSPITAL"] } },
        },
      },
      OR: [
        { role: { in: ["PATIENT"] } },
        { facilityStaffMembers: { some: { facilityRole: { in: ["NURSE"] } } } },
      ],
      doctorProfile: {
        is: {
          subscription: {
            is: {
              planId: { in: ["20000000-0000-4000-8000-000000000002"] },
              status: "ACTIVE",
            },
          },
        },
      },
    });
  });

  it("rejects unrecognized roles before building a target query", () => {
    expect(() => policyRulesSchema.parse({ roles: ["NOT_A_ROLE"] })).toThrow();
  });

  it("announces scheduled availability changes with their explicit time zone", () => {
    const rules = policyRulesSchema.parse({
      startsAt: "2026-02-01T00:00:00.000Z",
      endsAt: "2026-03-01T00:00:00.000Z",
      timezone: "UTC",
    });

    const message = platformPolicyNotificationBody("HOSPITAL", "DISABLED", rules, new Date("2026-01-01T00:00:00.000Z"));

    expect(message).toContain("will be disabled starting");
    expect(message).toContain("UTC");
    expect(message).toContain("until");
    expect(message).toContain("Existing records and active work are preserved.");
  });
});
