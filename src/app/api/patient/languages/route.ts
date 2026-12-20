import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { normalizeLanguageCode } from "@/lib/discovery/languages";

const schema = z.object({
  languages: z.array(z.object({
    code: z.string().trim().min(2).max(10),
    rank: z.number().int().min(0).max(9),
    requiresInterpreter: z.boolean().default(false),
  })).max(10),
});

async function patientFor(userId: string) {
  const patient = await prisma.patient.findFirst({
    where: { userId, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw notFound("Patient profile not found");
  return patient;
}

async function loadPreferences(patientId: string) {
  return prisma.patientLanguagePreference.findMany({
    where: { patientId },
    orderBy: { rank: "asc" },
    select: { languageCode: true, rank: true, requiresInterpreter: true },
  });
}

// GET /api/patient/languages — the signed-in patient's consultation languages.
export const GET = withAuth(["PATIENT"], async (_req, { user }) => {
  const patient = await patientFor(user.id);
  return NextResponse.json({ languages: await loadPreferences(patient.id) });
});

/**
 * PUT /api/patient/languages — replace consultation language preferences.
 * These preferences are private: they are never included in provider search results.
 */
export const PUT = withAuth(["PATIENT"], async (req, { user }) => {
  const patient = await patientFor(user.id);
  const { languages } = await parseBody(req, schema);

  const seen = new Set<string>();
  const ordered = [...languages]
    .sort((a, b) => a.rank - b.rank)
    .map((language, index) => {
      const code = normalizeLanguageCode(language.code);
      if (seen.has(code)) throw badRequest("Each language can only be selected once");
      seen.add(code);
      return { languageCode: code, rank: index, requiresInterpreter: language.requiresInterpreter };
    });

  const active = await prisma.supportedLanguage.findMany({
    where: { code: { in: [...seen] }, active: true },
    select: { code: true },
  });
  if (active.length !== seen.size) throw badRequest("One or more languages are not available");

  await prisma.$transaction(async (tx) => {
    await tx.patientLanguagePreference.deleteMany({ where: { patientId: patient.id } });
    if (ordered.length > 0) {
      await tx.patientLanguagePreference.createMany({
        data: ordered.map((row) => ({ patientId: patient.id, ...row })),
      });
    }
  });

  return NextResponse.json({ languages: await loadPreferences(patient.id) });
});
