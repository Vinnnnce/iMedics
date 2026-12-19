import type { AccountType, FacilityKind, FacilityStaffRole, Prisma, Role } from "@prisma/client";
import type { PolicyRules } from "./policy";

const GLOBAL_ROLES: readonly Role[] = ["PATIENT", "DOCTOR", "LAB_SCIENTIST", "ADMIN"];
const FACILITY_ROLES: readonly FacilityStaffRole[] = [
  "OWNER", "FACILITY_MANAGER", "DOCTOR", "LAB_SCIENTIST", "LAB_TECHNICIAN", "LAB_ASSISTANT",
  "PHLEBOTOMIST", "NURSE", "RADIOGRAPHER", "RECEPTIONIST", "ACCOUNTANT", "COMPLIANCE_OFFICER",
  "RADIOLOGIST", "DIAGNOSTIC_SPECIALIST", "PHARMACIST", "SURGEON", "DEPARTMENT_HEAD",
  "MEDICAL_RECORDS_OFFICER", "BILLING_OFFICER", "INSURANCE_OFFICER",
];

export function platformPolicyUserWhere(rules: PolicyRules): Prisma.UserWhereInput | null {
  const globalRoles = rules.roles.filter((role): role is Role => GLOBAL_ROLES.includes(role as Role));
  const facilityRoles = rules.roles.filter((role): role is FacilityStaffRole => FACILITY_ROLES.includes(role as FacilityStaffRole));
  const membershipFilter = {
    status: "ACTIVE" as const,
    ...(rules.facilityIds.length ? { facilityId: { in: rules.facilityIds } } : {}),
    ...(rules.facilityTypes.length ? { facility: { kind: { in: rules.facilityTypes as FacilityKind[] } } } : {}),
  };
  const roleFilters: Prisma.UserWhereInput[] = [];
  if (globalRoles.length) roleFilters.push({ role: { in: globalRoles } });
  if (facilityRoles.length) {
    roleFilters.push({
      facilityStaffMembers: {
        some: { ...membershipFilter, facilityRole: { in: facilityRoles } },
      },
    });
  }
  if (rules.roles.length && !roleFilters.length) return null;

  return {
    deletedAt: null,
    ...(rules.accountTypes.length ? { accountType: { in: rules.accountTypes as AccountType[] } } : {}),
    ...(rules.roles.length ? { OR: roleFilters } : {}),
    ...(rules.countries.length ? { country: { in: rules.countries } } : {}),
    ...(rules.facilityIds.length || rules.facilityTypes.length
      ? { facilityStaffMembers: { some: membershipFilter } }
      : {}),
    ...(rules.subscriptionPlans.length
      ? {
          doctorProfile: {
            is: {
              subscription: {
                is: {
                  planId: { in: rules.subscriptionPlans },
                  status: "ACTIVE",
                  currentPeriodEnd: { gt: new Date() },
                },
              },
            },
          },
        }
      : {}),
  };
}

export function platformPolicyNotificationBody(resource: string, mode: string, rules: PolicyRules, now = new Date()) {
  const state = mode.toLowerCase().replaceAll("_", " ");
  const start = rules.startsAt ? new Date(rules.startsAt) : null;
  const end = rules.endsAt ? new Date(rules.endsAt) : null;
  const format = (date: Date) => `${date.toLocaleString("en-US", { timeZone: rules.timezone })} ${rules.timezone}`;
  const availability = start && start > now
    ? `will be ${state} starting ${format(start)}`
    : `is now ${state}`;
  const endNotice = end && end > now ? ` until ${format(end)}` : "";
  return `${resource} ${availability}${endNotice}. Existing records and active work are preserved.`;
}
