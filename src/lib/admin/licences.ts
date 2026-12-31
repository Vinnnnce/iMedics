import { prisma } from "../prisma";

export const LICENCE_WARNING_DAYS = 90;
const DAY = 86_400_000;

/** Whole days until a licence expires; 0 or less means it has expired. */
export const daysUntil = (expiry: Date, now = new Date()) => Math.ceil((expiry.getTime() - now.getTime()) / DAY);

/** Verified doctors whose licence has expired or expires soon, plus how many have no date recorded. */
export async function getLicenceTracker(now = new Date()) {
  const verified = { verificationStatus: "VERIFIED" as const, user: { deletedAt: null } };
  const [expiring, missing] = await Promise.all([
    prisma.doctorProfile.findMany({
      where: { ...verified, licenseExpiry: { lte: new Date(now.getTime() + LICENCE_WARNING_DAYS * DAY) } },
      orderBy: { licenseExpiry: "asc" },
      take: 50,
      select: { id: true, userId: true, doctorNumber: true, licenseExpiry: true, user: { select: { name: true } } },
    }),
    prisma.doctorProfile.count({ where: { ...verified, licenseExpiry: null } }),
  ]);
  return {
    missing,
    expiring: expiring.map((d) => ({ ...d, licenseExpiry: d.licenseExpiry as Date, days: daysUntil(d.licenseExpiry as Date, now) })),
  };
}
