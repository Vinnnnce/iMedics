import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { parseCoordinates, parseRadius } from "@/lib/discovery/geo";
import { searchProviders, PROVIDER_TYPES, type ProviderType } from "@/lib/discovery/search";
import { normalizeLanguageCode } from "@/lib/discovery/languages";

const querySchema = z.object({
  type: z.enum(PROVIDER_TYPES).optional(),
  q: z.string().trim().max(100).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  country: z.string().trim().max(2).optional(),
  specialty: z.string().trim().max(120).optional(),
  service: z.string().trim().max(120).optional(),
  language: z.string().trim().regex(/^[a-zA-Z]{2,3}$/).optional(),
  lat: z.string().optional(),
  lng: z.string().optional(),
  radius: z.string().optional(),
  page: z.coerce.number().int().min(1).max(500).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).optional(),
  accepting: z.enum(["true", "false"]).optional(),
});

/**
 * GET /api/discovery/search — verified provider discovery across the network.
 * Any signed-in patient or doctor may search. Only public provider information
 * is returned; patient records, addresses and contact details are never included.
 */
export const GET = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = querySchema.parse(params);
  const coordinates = parseCoordinates(parsed.lat, parsed.lng);

  const patient = user.role === "PATIENT"
    ? await prisma.patient.findFirst({
        where: { userId: user.id, deletedAt: null },
        select: {
          languagePreferences: {
            select: { languageCode: true, rank: true, requiresInterpreter: true },
            orderBy: { rank: "asc" },
          },
        },
      })
    : null;

  const result = await searchProviders({
    type: parsed.type as ProviderType | undefined,
    q: parsed.q,
    city: parsed.city,
    state: parsed.state,
    country: parsed.country,
    specialty: parsed.specialty,
    service: parsed.service,
    language: parsed.language ? normalizeLanguageCode(parsed.language) : undefined,
    latitude: coordinates?.latitude,
    longitude: coordinates?.longitude,
    radiusKm: parseRadius(parsed.radius),
    page: parsed.page,
    pageSize: parsed.pageSize,
    acceptingOnly: parsed.accepting !== "false",
    patientLanguages: patient?.languagePreferences.map((preference) => ({
      code: preference.languageCode,
      rank: preference.rank,
      requiresInterpreter: preference.requiresInterpreter,
    })),
  });

  return NextResponse.json({
    ...result,
    appliedLocation: coordinates ? { approximate: true, radiusKm: parseRadius(parsed.radius) } : null,
  });
});
