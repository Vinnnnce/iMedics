import type { FacilityKind, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatDistance, haversineKm, isValidCoordinate } from "./geo";
import {
  matchConsultationLanguage, type DoctorLanguage, type LanguageProficiency, type PatientLanguage,
} from "./languages";

export const PROVIDER_TYPES = ["DOCTOR", "HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

export const PROVIDER_TYPE_LABELS: Record<ProviderType, string> = {
  DOCTOR: "Doctor",
  HOSPITAL: "Hospital",
  LABORATORY: "Laboratory",
  DIAGNOSTIC_CENTRE: "Diagnostic centre",
  PHARMACY: "Pharmacy",
};

const FACILITY_DIRECTORY: Record<Exclude<ProviderType, "DOCTOR">, string> = {
  HOSPITAL: "hospitals",
  LABORATORY: "laboratories",
  DIAGNOSTIC_CENTRE: "diagnostic-centres",
  PHARMACY: "pharmacies",
};

export interface DiscoveryLanguage {
  code: string;
  name: string;
  proficiency?: LanguageProficiency;
  verified?: boolean;
}

export interface DiscoveryResult {
  id: string;
  type: ProviderType;
  name: string;
  avatarUrl?: string | null;
  subtitle: string | null;
  href: string;
  verified: boolean;
  rating: number;
  ratingCount: number;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  distanceLabel: string | null;
  languages: DiscoveryLanguage[];
  services: string[];
  consultationModes: string[];
  fee: number | null;
  currency: string | null;
  /** Plain-language reasons this provider matched, shown to the patient. */
  reasons: string[];
}

export interface DiscoverySearchInput {
  type?: ProviderType;
  q?: string;
  city?: string;
  state?: string;
  country?: string;
  specialty?: string;
  language?: string;
  service?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number | null;
  page?: number;
  pageSize?: number;
  /** The signed-in patient's language preferences, used for transparent ranking. */
  patientLanguages?: PatientLanguage[];
  acceptingOnly?: boolean;
}

export interface DiscoverySearchResult {
  results: DiscoveryResult[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  /** True when the candidate cap was reached, so counts are a lower bound. */
  limited: boolean;
}

const CANDIDATE_CAP = 200;

function text(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, 120) : undefined;
}

function buildReasons(options: {
  verified: boolean;
  languageReason: string | null;
  distanceKm: number | null;
  specialtyMatched: boolean;
  accepting: boolean;
  serviceMatched: boolean;
}): string[] {
  const reasons: string[] = [];
  if (options.specialtyMatched) reasons.push("Matches your selected specialty or service");
  if (options.serviceMatched) reasons.push("Offers the service you searched for");
  if (options.languageReason) reasons.push(options.languageReason);
  if (options.distanceKm !== null) reasons.push(formatDistance(options.distanceKm) ?? "Near your search area");
  if (options.accepting) reasons.push("Accepting new patients");
  if (options.verified) reasons.push("Verified by Medic1905");
  return reasons;
}

/** Load the language catalogue once per search for display names. */
async function languageCatalogue(): Promise<Map<string, string>> {
  const rows = await prisma.supportedLanguage.findMany({
    where: { active: true },
    select: { code: true, name: true },
  });
  return new Map(rows.map((row) => [row.code, row.name]));
}

function doctorLanguages(
  rows: { languageCode: string; proficiency: LanguageProficiency; verified: boolean }[],
  catalogue: Map<string, string>,
): DoctorLanguage[] {
  return rows.map((row) => ({
    code: row.languageCode,
    name: catalogue.get(row.languageCode) ?? row.languageCode.toUpperCase(),
    proficiency: row.proficiency,
    verified: row.verified,
  }));
}

async function searchDoctors(input: DiscoverySearchInput, catalogue: Map<string, string>) {
  const where: Prisma.DoctorProfileWhereInput = {
    verificationStatus: "VERIFIED",
    user: { status: "ACTIVE", deletedAt: null },
    ...(input.acceptingOnly === false ? {} : { acceptingPatients: true }),
    ...(text(input.specialty) ? { specialty: { contains: text(input.specialty), mode: "insensitive" } } : {}),
    ...(text(input.city) ? { city: { equals: text(input.city), mode: "insensitive" } } : {}),
    ...(text(input.state) ? { state: { equals: text(input.state), mode: "insensitive" } } : {}),
    ...(text(input.country) ? { country: { equals: text(input.country), mode: "insensitive" } } : {}),
    ...(input.language ? { consultationLanguages: { some: { languageCode: input.language } } } : {}),
    ...(text(input.q) || text(input.service)
      ? {
          OR: [
            ...(text(input.q)
              ? [
                  { user: { name: { contains: text(input.q), mode: "insensitive" as const } } },
                  { specialty: { contains: text(input.q), mode: "insensitive" as const } },
                  { subSpecialty: { contains: text(input.q), mode: "insensitive" as const } },
                  { city: { contains: text(input.q), mode: "insensitive" as const } },
                  { location: { contains: text(input.q), mode: "insensitive" as const } },
                ]
              : []),
            ...(text(input.service)
              ? [{ services: { some: { isActive: true, name: { contains: text(input.service), mode: "insensitive" as const } } } }]
              : []),
          ],
        }
      : {}),
  };

  const rows = await prisma.doctorProfile.findMany({
    where,
    orderBy: [{ ratingAvg: "desc" }, { ratingCount: "desc" }],
    take: CANDIDATE_CAP,
    select: {
      id: true,
      specialty: true,
      subSpecialty: true,
      professionalTitle: true,
      languages: true,
      consultationModes: true,
      consultationFee: true,
      currency: true,
      city: true,
      state: true,
      country: true,
      latitude: true,
      longitude: true,
      ratingAvg: true,
      ratingCount: true,
      acceptingPatients: true,
      user: { select: { name: true, avatarUrl: true } },
      consultationLanguages: { select: { languageCode: true, proficiency: true, verified: true } },
      services: { where: { isActive: true }, select: { name: true }, take: 5 },
    },
  });

  const results = rows.flatMap((row): DiscoveryResult[] => {
    const hasCoordinates = row.latitude !== null && row.longitude !== null
      && isValidCoordinate(row.latitude, row.longitude);
    const distanceKm = hasCoordinates && input.latitude !== undefined && input.longitude !== undefined
      ? haversineKm(input.latitude, input.longitude, row.latitude as number, row.longitude as number)
      : null;
    if (input.radiusKm != null && (distanceKm === null || distanceKm > input.radiusKm)) return [];

    const languages = doctorLanguages(row.consultationLanguages, catalogue);
    const match = input.patientLanguages?.length
      ? matchConsultationLanguage(input.patientLanguages, languages)
      : null;
    const specialtyMatched = Boolean(text(input.specialty))
      && (row.specialty ?? "").toLowerCase().includes((text(input.specialty) ?? "").toLowerCase());
    const serviceMatched = Boolean(text(input.service));
    return [{
      id: row.id,
      type: "DOCTOR",
      name: row.user.name,
      avatarUrl: row.user.avatarUrl,
      subtitle: [row.professionalTitle, row.specialty, row.subSpecialty].filter(Boolean).join(" · ") || null,
      href: `/doctors/${row.id}`,
      verified: true,
      rating: row.ratingAvg,
      ratingCount: row.ratingCount,
      city: row.city,
      state: row.state,
      country: row.country,
      latitude: row.latitude,
      longitude: row.longitude,
      distanceKm,
      distanceLabel: formatDistance(distanceKm),
      languages: languages.map((item) => ({ code: item.code, name: item.name ?? item.code, proficiency: item.proficiency, verified: item.verified })),
      services: row.services.map((service) => service.name),
      consultationModes: row.consultationModes,
      fee: row.consultationFee === null ? null : Number(row.consultationFee),
      currency: row.currency,
      reasons: buildReasons({
        verified: true,
        languageReason: match?.reason ?? null,
        distanceKm,
        specialtyMatched,
        accepting: row.acceptingPatients,
        serviceMatched,
      }),
    }];
  });

  return results;
}

async function searchFacilities(
  input: DiscoverySearchInput,
  catalogue: Map<string, string>,
): Promise<DiscoveryResult[]> {
  const kinds: FacilityKind[] = input.type && input.type !== "DOCTOR"
    ? [input.type as FacilityKind]
    : ["HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"];

  const languageName = input.language
    ? [...catalogue.entries()].find(([code]) => code === input.language)?.[1]
    : undefined;

  const where: Prisma.LabStaffProfileWhereInput = {
    isPublished: true,
    verificationStatus: "VERIFIED",
    kind: { in: kinds },
    user: { status: "ACTIVE", deletedAt: null },
    ...(text(input.city) ? { city: { equals: text(input.city), mode: "insensitive" } } : {}),
    ...(text(input.state) ? { state: { equals: text(input.state), mode: "insensitive" } } : {}),
    ...(text(input.country) ? { country: { equals: text(input.country), mode: "insensitive" } } : {}),
    ...(languageName ? { languagesSpoken: { has: languageName } } : {}),
    ...(text(input.q) || text(input.specialty) || text(input.service)
      ? {
          OR: [
            ...(text(input.q)
              ? [
                  { laboratoryName: { contains: text(input.q), mode: "insensitive" as const } },
                  { about: { contains: text(input.q), mode: "insensitive" as const } },
                  { tagline: { contains: text(input.q), mode: "insensitive" as const } },
                  { city: { contains: text(input.q), mode: "insensitive" as const } },
                  { addressLine: { contains: text(input.q), mode: "insensitive" as const } },
                ]
              : []),
            ...(text(input.specialty)
              ? [{ facilityDepartments: { some: { name: { contains: text(input.specialty), mode: "insensitive" as const }, active: true } } }]
              : []),
            ...(text(input.service)
              ? [{ services: { some: { isActive: true, name: { contains: text(input.service), mode: "insensitive" as const } } } }]
              : []),
          ],
        }
      : {}),
  };

  const rows = await prisma.labStaffProfile.findMany({
    where,
    orderBy: [{ ratingAvg: "desc" }, { ratingCount: "desc" }],
    take: CANDIDATE_CAP,
    select: {
      id: true,
      slug: true,
      laboratoryName: true,
      tagline: true,
      city: true,
      state: true,
      country: true,
      latitude: true,
      longitude: true,
      ratingAvg: true,
      ratingCount: true,
      kind: true,
      languagesSpoken: true,
      services: {
        where: { isActive: true },
        select: { name: true },
        take: 6,
        orderBy: { name: "asc" },
      },
    },
  });

  return rows.flatMap((row): DiscoveryResult[] => {
    const hasCoordinates = row.latitude !== null && row.longitude !== null
      && isValidCoordinate(row.latitude, row.longitude);
    const distanceKm = hasCoordinates && input.latitude !== undefined && input.longitude !== undefined
      ? haversineKm(input.latitude, input.longitude, row.latitude as number, row.longitude as number)
      : null;
    if (input.radiusKm != null && (distanceKm === null || distanceKm > input.radiusKm)) return [];
    if (!row.kind || !row.slug) return [];

    const type = row.kind;
    const specialtyMatched = Boolean(text(input.specialty));
    return [{
      id: row.id,
      type,
      name: row.laboratoryName ?? ProviderTypeLabel(type),
      subtitle: row.tagline,
      href: `/${FACILITY_DIRECTORY[type]}/${row.slug}`,
      verified: true,
      rating: row.ratingAvg,
      ratingCount: row.ratingCount,
      city: row.city,
      state: row.state,
      country: row.country,
      latitude: row.latitude,
      longitude: row.longitude,
      distanceKm,
      distanceLabel: formatDistance(distanceKm),
      languages: row.languagesSpoken.map((name) => {
        const code = [...catalogue.entries()].find(([, label]) => label.toLowerCase() === name.toLowerCase())?.[0] ?? name.toLowerCase().slice(0, 2);
        return { code, name };
      }),
      services: row.services.map((service) => service.name),
      consultationModes: [],
      fee: null,
      currency: null,
      reasons: buildReasons({
        verified: true,
        languageReason: null,
        distanceKm,
        specialtyMatched,
        accepting: false,
        serviceMatched: Boolean(text(input.service)),
      }),
    }];
  });
}

function ProviderTypeLabel(type: ProviderType): string {
  return PROVIDER_TYPE_LABELS[type];
}

/**
 * Search the connected provider network.
 *
 * Only verified, published, active providers are returned. Distance is applied
 * before pagination so a radius search never leaks providers beyond the chosen
 * area. Providers without coordinates are excluded from a radius search rather
 * than being shown with a guessed distance.
 */
export async function searchProviders(input: DiscoverySearchInput): Promise<DiscoverySearchResult> {
  const page = Math.max(1, Math.min(500, Math.trunc(input.page ?? 1)));
  const pageSize = Math.max(1, Math.min(50, Math.trunc(input.pageSize ?? 20)));
  const catalogue = await languageCatalogue();

  const [doctors, facilities] = await Promise.all([
    !input.type || input.type === "DOCTOR" ? searchDoctors(input, catalogue) : Promise.resolve([]),
    !input.type || input.type !== "DOCTOR" ? searchFacilities(input, catalogue) : Promise.resolve([]),
  ]);

  const merged = [...doctors, ...facilities];
  merged.sort((a, b) => {
    const aLanguage = a.reasons.some((reason) => reason.startsWith("Consults in")) ? 1 : 0;
    const bLanguage = b.reasons.some((reason) => reason.startsWith("Consults in")) ? 1 : 0;
    if (aLanguage !== bLanguage) return bLanguage - aLanguage;
    if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
    if (a.distanceKm !== null) return -1;
    if (b.distanceKm !== null) return 1;
    return b.rating - a.rating || a.name.localeCompare(b.name);
  });

  const total = merged.length;
  const start = (page - 1) * pageSize;
  return {
    results: merged.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    hasMore: start + pageSize < total,
    limited: doctors.length >= CANDIDATE_CAP || facilities.length >= CANDIDATE_CAP,
  };
}

/** Services and specialties available for filters across the network. */
export async function discoveryFilterOptions(kind: ProviderType) {
  if (kind === "DOCTOR") {
    const [specialties, languages] = await Promise.all([
      prisma.doctorProfile.findMany({
        where: { verificationStatus: "VERIFIED", specialty: { not: null } },
        distinct: ["specialty"],
        select: { specialty: true },
        orderBy: { specialty: "asc" },
        take: 100,
      }),
      prisma.doctorConsultationLanguage.findMany({
        where: { doctor: { verificationStatus: "VERIFIED" } },
        distinct: ["languageCode"],
        select: { languageCode: true },
      }),
    ]);
    return {
      specialties: specialties.map((row) => row.specialty).filter((value): value is string => Boolean(value)),
      languageCodes: languages.map((row) => row.languageCode),
    };
  }

  const [departments, services, facilities] = await Promise.all([
    prisma.facilityDepartment.findMany({
      where: { active: true, facility: { isPublished: true, verificationStatus: "VERIFIED", kind } },
      distinct: ["name"],
      select: { name: true },
      orderBy: { name: "asc" },
      take: 100,
    }),
    prisma.facilityService.findMany({
      where: { isActive: true, facility: { isPublished: true, verificationStatus: "VERIFIED", kind } },
      distinct: ["name"],
      select: { name: true },
      orderBy: { name: "asc" },
      take: 100,
    }),
    prisma.labStaffProfile.findMany({
      where: { isPublished: true, verificationStatus: "VERIFIED", kind },
      select: { languagesSpoken: true },
      take: 500,
    }),
  ]);
  return {
    specialties: departments.map((row) => row.name),
    services: services.map((row) => row.name),
    languagesSpoken: [...new Set(facilities.flatMap((row) => row.languagesSpoken))].sort(),
  };
}
