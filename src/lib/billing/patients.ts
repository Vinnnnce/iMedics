import { prisma } from "@/lib/prisma";

/**
 * Patients this facility may bill: those already linked to it through an encounter, admission, booking,
 * coverage record or clinical document, found by name or case number. A patient seen only elsewhere is
 * never returned, so an invoice cannot be raised against a stranger.
 */
export function searchBillablePatients(facilityId: string, q: string) {
  return prisma.patient.findMany({
    where: {
      deletedAt: null,
      OR: [
        { caseNumber: { contains: q, mode: "insensitive" } },
        { firstName: { contains: q, mode: "insensitive" } },
        { lastName: { contains: q, mode: "insensitive" } },
      ],
      AND: [{
        OR: [
          { encounters: { some: { facilityId } } },
          { admissions: { some: { facilityId } } },
          { facilityBookings: { some: { service: { facilityId } } } },
          { payerCoverages: { some: { facilityId } } },
          { clinicalDocuments: { some: { facilityId } } },
        ],
      }],
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 15,
    select: { id: true, caseNumber: true, firstName: true, lastName: true },
  });
}
