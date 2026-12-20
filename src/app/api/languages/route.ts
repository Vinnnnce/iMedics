import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";

/**
 * GET /api/languages — the active consultation-language catalogue.
 * The list is database-backed so operators can add languages without a release.
 */
export const GET = withAuth(null, async () => {
  const languages = await prisma.supportedLanguage.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { code: true, name: true, nativeName: true },
  });
  return NextResponse.json({ languages });
});
