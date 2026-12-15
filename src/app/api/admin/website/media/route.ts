import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { requireAdminPermission } from "@/lib/superadmin/access";
import { SITE_CONTENT_TAG } from "@/lib/cms/store";

export const dynamic = "force-dynamic";

/** A local public path, a site-media delivery path, or an https URL. */
const mediaUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) =>
      (value.startsWith("/") && !value.startsWith("//")) || value.startsWith("https://"),
    "Use a site path or an https:// URL",
  );

const createSchema = z.object({
  url: mediaUrl,
  key: z.string().trim().max(500).optional(),
  title: z.string().trim().min(1).max(160),
  altText: z.string().trim().min(1).max(300),
  caption: z.string().trim().max(500).nullable().optional(),
  credit: z.string().trim().max(200).nullable().optional(),
  folder: z.string().trim().min(1).max(80).default("General"),
  mimeType: z.string().trim().min(1).max(120),
  width: z.number().int().positive().max(20000).nullable().optional(),
  height: z.number().int().positive().max(20000).nullable().optional(),
  sizeBytes: z.number().int().positive().max(50_000_000).nullable().optional(),
});

const updateSchema = createSchema.partial().extend({ id: z.string().uuid() });

async function usageCount(url: string) {
  const [sections, ads, news, podcasts] = await Promise.all([
    prisma.siteSection.count({ where: { image: { url } } }),
    prisma.ad.count({ where: { imageUrl: url } }),
    prisma.newsArticle.count({ where: { coverImageUrl: url } }),
    prisma.podcastEpisode.count({ where: { coverImageUrl: url } }),
  ]);
  return sections + ads + news + podcasts;
}

// GET /api/admin/website/media — the library with usage counts.
export const GET = withAuth(["ADMIN"], async (_req, { user }) => {
  await requireAdminPermission(user, "WEBSITE", "VIEW");
  const assets = await prisma.siteMediaAsset.findMany({
    orderBy: [{ folder: "asc" }, { createdAt: "desc" }],
    take: 500,
  });
  const counts = await Promise.all(
    assets.map(async (asset) => ({
      id: asset.id,
      used: await usageCount(asset.url),
    })),
  );
  const byId = new Map(counts.map((c) => [c.id, c.used]));
  return NextResponse.json({
    assets: assets.map((asset) => ({ ...asset, usageCount: byId.get(asset.id) ?? 0 })),
  });
});

// POST — register an uploaded or existing asset in the library.
export const POST = withAuth(["ADMIN"], async (req, { user }) => {
  await requireAdminPermission(user, "WEBSITE", "EDIT");
  const body = await parseBody(req, createSchema);
  const asset = await prisma.siteMediaAsset.create({
    data: {
      ...body,
      key: body.key ?? body.url,
      uploadedById: user.id,
    },
  });
  await writeAudit({
    userId: user.id, actorRole: user.role, action: "ADMIN_CONTENT_CHANGED",
    resourceType: "SiteMediaAsset", resourceId: asset.id,
    details: { registered: true, url: body.url }, req,
  });
  revalidateTag(SITE_CONTENT_TAG, "max");
  return NextResponse.json({ success: true, asset }, { status: 201 });
});

// PATCH — edit alt text, caption, credit, folder or placement metadata.
export const PATCH = withAuth(["ADMIN"], async (req, { user }) => {
  await requireAdminPermission(user, "WEBSITE", "EDIT");
  const { id, ...data } = await parseBody(req, updateSchema);
  const existing = await prisma.siteMediaAsset.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw notFound("Asset not found");
  const asset = await prisma.siteMediaAsset.update({ where: { id }, data });
  await writeAudit({
    userId: user.id, actorRole: user.role, action: "ADMIN_CONTENT_CHANGED",
    resourceType: "SiteMediaAsset", resourceId: id,
    details: { changed: Object.keys(data) }, req,
  });
  revalidateTag(SITE_CONTENT_TAG, "max");
  return NextResponse.json({ success: true, asset });
});

const deleteSchema = z.object({ id: z.string().uuid() });

// DELETE — only unused assets can be removed; the check is server-side.
export const DELETE = withAuth(["ADMIN"], async (req, { user }) => {
  await requireAdminPermission(user, "WEBSITE", "DELETE");
  const { id } = await parseBody(req, deleteSchema);
  const asset = await prisma.siteMediaAsset.findUnique({ where: { id } });
  if (!asset) throw notFound("Asset not found");
  const used = await usageCount(asset.url);
  if (used > 0) throw badRequest(`This image is still used in ${used} place${used === 1 ? "" : "s"}. Replace it there first.`);
  await prisma.siteMediaAsset.delete({ where: { id } });
  await writeAudit({
    userId: user.id, actorRole: user.role, action: "ADMIN_CONTENT_CHANGED",
    resourceType: "SiteMediaAsset", resourceId: id,
    details: { removed: true, url: asset.url }, req,
  });
  revalidateTag(SITE_CONTENT_TAG, "max");
  return NextResponse.json({ success: true });
});
