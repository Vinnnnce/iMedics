import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { badRequest } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { LANGUAGE_PROFICIENCIES, normalizeLanguageCode } from "@/lib/discovery/languages";

const schema = z.object({
  languages: z.array(z.object({
    code: z.string().trim().min(2).max(10),
    proficiency: z.enum(LANGUAGE_PROFICIENCIES),
  })).max(15),
});

async function loadLanguages(doctorId: string) {
  return prisma.doctorConsultationLanguage.findMany({
    where: { doctorId },
    orderBy: { createdAt: "asc" },
    select: { languageCode: true, proficiency: true, verified: true },
  });
}

// GET /api/doctors/me/languages — languages this doctor consults in.
export const GET = withAuth(["DOCTOR"], async (_req, { user }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  return NextResponse.json({ languages: await loadLanguages(doctor.id) });
});

/**
 * PUT /api/doctors/me/languages — replace the doctor's consultation languages.
 * Proficiency is self-declared; verification is never granted by this endpoint.
 */
export const PUT = withAuth(["DOCTOR"], async (req, { user }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const { languages } = await parseBody(req, schema);

  const normalized = new Map<string, (typeof LANGUAGE_PROFICIENCIES)[number]>();
  for (const language of languages) {
    const code = normalizeLanguageCode(language.code);
    if (normalized.has(code)) throw badRequest("Each language can only be selected once");
    normalized.set(code, language.proficiency);
  }

  const active = await prisma.supportedLanguage.findMany({
    where: { code: { in: [...normalized.keys()] }, active: true },
    select: { code: true },
  });
  if (active.length !== normalized.size) throw badRequest("One or more languages are not available");

  await prisma.$transaction(async (tx) => {
    await tx.doctorConsultationLanguage.deleteMany({ where: { doctorId: doctor.id } });
    if (normalized.size > 0) {
      await tx.doctorConsultationLanguage.createMany({
        data: [...normalized.entries()].map(([languageCode, proficiency]) => ({
          doctorId: doctor.id,
          languageCode,
          proficiency,
        })),
      });
    }
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    action: "DOCTOR_CONSULTATION_LANGUAGES_UPDATED",
    resourceType: "DoctorProfile",
    resourceId: doctor.id,
    details: { languages: [...normalized.keys()] },
    req,
  });

  return NextResponse.json({ languages: await loadLanguages(doctor.id) });
});
