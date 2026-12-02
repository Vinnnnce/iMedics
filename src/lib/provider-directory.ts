import { prisma } from "./prisma";
import { badRequest } from "./errors";
import { connectionAllows, normaliseScopes, type SharingScope } from "./partners";

export type ProviderKind = "LABORATORY" | "DIAGNOSTIC" | "PHARMACY";

export interface DirectoryProvider {
  partnerId: string;
  facilityId: string | null;
  name: string;
  branchName: string | null;
  kind: string;
  relationship: string;
  operatingStatus: string;
  scopes: Record<string, boolean>;
  services: unknown;
}

/**
 * Destinations a hospital may route orders to: its partners with an ACTIVE connection that grants ORDERS.
 * Used by the order forms so clinicians pick from authorised providers only, with relationship type shown.
 */
export async function listAuthorisedProviders(hospitalId: string, kind: ProviderKind, scope: SharingScope = "ORDERS"): Promise<DirectoryProvider[]> {
  const partners = await prisma.partnerOrganisation.findMany({
    where: { hospitalId, kind, archivedAt: null },
    orderBy: { name: "asc" },
    include: { connections: { select: { status: true, scopes: true } } },
  });
  return partners
    .filter((p) => connectionAllows(p.connections[0], scope))
    .map((p) => ({
      partnerId: p.id, facilityId: p.linkedFacilityId, name: p.name, branchName: p.branchName, kind: p.kind, relationship: p.relationship,
      operatingStatus: p.operatingStatus, scopes: normaliseScopes(p.connections[0]?.scopes), services: p.serviceCatalogue,
    }));
}

/** True when the hospital maintains a partner directory for this kind (managed routing is then enforced on orders). */
export async function isManagedRouting(hospitalId: string, kind: ProviderKind): Promise<boolean> {
  return (await prisma.partnerOrganisation.count({ where: { hospitalId, kind, archivedAt: null } })) > 0;
}

/**
 * Enforce provider selection on an order. A hospital that maintains a partner directory for this kind has opted into
 * managed routing: the chosen facility must be an ACTIVE, ORDERS-scoped partner. A hospital with no partners of that kind
 * keeps the original behaviour (any verified facility), so existing deployments are not broken.
 */
export async function assertProviderAuthorised(hospitalId: string, facilityId: string, kind: ProviderKind, scope: SharingScope = "ORDERS"): Promise<void> {
  if (!(await isManagedRouting(hospitalId, kind))) return;
  const authorised = await listAuthorisedProviders(hospitalId, kind, scope);
  if (!authorised.some((p) => p.facilityId === facilityId)) {
    throw badRequest("This provider is not an authorised partner for your hospital. Choose one from your connected providers.");
  }
}
