import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { requireAdminPermission } from "@/lib/superadmin/access";
import { ensurePageRows, listAdminPages, SITE_CONTENT_TAG } from "@/lib/cms/store";
import { pageDefinition } from "@/lib/cms/registry";
import { parseTeamMembers } from "@/lib/cms/team";

export const dynamic = "force-dynamic";

const sectionSchema = z.object({
  key: z.string().trim().min(1).max(80),
  content: z.record(z.string(), z.string().max(4000)),
  visible: z.boolean().optional(),
  imageId: z.string().uuid().nullable().optional(),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
});

const bodySchema = z.object({
  action: z.enum(["SAVE", "PUBLISH", "ROLLBACK"]),
  sections: z.array(sectionSchema).max(40).optional(),
  versionId: z.string().uuid().optional(),
  label: z.string().trim().max(160).optional(),
});

/** GET /api/admin/website/pages/[key] — page sections plus version history. */
export const GET = withAuth<{ key: string }>(["ADMIN"], async (req, { params, user }) => {
  const { key } = await params;
  await requireAdminPermission(user, "WEBSITE", "VIEW");
  const pages = await listAdminPages();
  const page = pages.find((p) => p.key === key);
  if (!page) throw notFound("Page not found");
  const stored = await prisma.sitePage.findUnique({
    where: { key },
    select: {
      id: true,
      status: true,
      updatedAt: true,
      versions: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, label: true, createdAt: true, createdById: true },
      },
    },
  });
  return NextResponse.json({ page, versions: stored?.versions ?? [] });
});

/**
 * PATCH — save a draft, publish it, or roll back to a stored version.
 * Draft edits never touch publishedContent, so visitors keep seeing the live
 * page until Publish succeeds.
 */
export const PATCH = withAuth<{ key: string }>(["ADMIN"], async (req, { params, user }) => {
  const { key } = await params;
  await requireAdminPermission(user, "WEBSITE", "EDIT");
  const definition = pageDefinition(key);
  if (!definition) throw badRequest("This page is not registered for editing");
  const body = await parseBody(req, bodySchema);

  const pageId = await ensurePageRows(key);

  if (body.action === "ROLLBACK") {
    if (!body.versionId) throw badRequest("Select a version to restore");
    const version = await prisma.siteContentVersion.findFirst({
      where: { id: body.versionId, pageId },
      select: { snapshot: true, label: true },
    });
    if (!version) throw notFound("Version not found");
    const snapshot = version.snapshot as { sections?: Record<string, Record<string, string>> };
    const sections = snapshot.sections ?? {};
    await prisma.$transaction(async (tx) => {
      for (const [sectionKey, content] of Object.entries(sections)) {
        if (!definition.sections.some((s) => s.key === sectionKey)) continue;
        await tx.siteSection.update({
          where: { pageId_key: { pageId, key: sectionKey } },
          data: { content, publishedContent: content, publishedAt: new Date(), updatedById: user.id },
        });
      }
      await tx.sitePage.update({ where: { id: pageId }, data: { status: "PUBLISHED" } });
    });
    await writeAudit({
      userId: user.id, actorRole: user.role, action: "ADMIN_CONTENT_CHANGED",
      resourceType: "SitePage", resourceId: pageId,
      details: { action: "rollback", versionId: body.versionId, page: key }, req,
    });
    revalidateTag(SITE_CONTENT_TAG, "max");
    return NextResponse.json({ success: true, restored: version.label });
  }

  const incoming = body.sections;
  if (!incoming?.length) throw badRequest("No sections were supplied");

  for (const section of incoming) {
    if (!definition.sections.some((s) => s.key === section.key)) {
      throw badRequest(`Unknown section: ${section.key}`);
    }
    if (key === "team" && section.key === "members") {
      try {
        parseTeamMembers(section.content.members ?? "");
      } catch {
        throw badRequest("Team profiles must have a name and a valid local or HTTPS photo URL.");
      }
    }
  }

  if (body.action === "SAVE") {
    await prisma.$transaction(
      incoming.map((section) =>
        prisma.siteSection.update({
          where: { pageId_key: { pageId, key: section.key } },
          data: {
            content: section.content,
            visible: section.visible,
            imageId: section.imageId,
            scheduledAt: section.scheduledAt ? new Date(section.scheduledAt) : null,
            updatedById: user.id,
          },
        }),
      ),
    );
    await writeAudit({
      userId: user.id, actorRole: user.role, action: "ADMIN_CONTENT_CHANGED",
      resourceType: "SitePage", resourceId: pageId,
      details: { action: "save-draft", page: key, sections: incoming.map((s) => s.key) }, req,
    });
    revalidateTag(SITE_CONTENT_TAG, "max");
    return NextResponse.json({ success: true, status: "DRAFT" });
  }

  // PUBLISH: snapshot the outgoing content first, then promote drafts.
  const current = await prisma.siteSection.findMany({
    where: { pageId },
    select: { key: true, content: true, publishedContent: true },
  });
  const snapshot: Record<string, Record<string, string>> = {};
  for (const section of current) {
    const live = section.publishedContent ?? section.content;
    if (live && typeof live === "object" && !Array.isArray(live)) {
      snapshot[section.key] = live as Record<string, string>;
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.siteContentVersion.create({
      data: {
        pageId,
        label: body.label || `Published ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
        snapshot: { sections: snapshot },
        createdById: user.id,
      },
    });
    for (const section of incoming) {
      await tx.siteSection.update({
        where: { pageId_key: { pageId, key: section.key } },
        data: {
          content: section.content,
          publishedContent: section.content,
          visible: section.visible ?? true,
          imageId: section.imageId,
          publishedAt: new Date(),
          scheduledAt: section.scheduledAt ? new Date(section.scheduledAt) : null,
          updatedById: user.id,
        },
      });
    }
    await tx.sitePage.update({ where: { id: pageId }, data: { status: "PUBLISHED" } });
  });

  await writeAudit({
    userId: user.id, actorRole: user.role, action: "ADMIN_CONTENT_CHANGED",
    resourceType: "SitePage", resourceId: pageId,
    details: { action: "publish", page: key, sections: incoming.map((s) => s.key) }, req,
  });
  revalidateTag(SITE_CONTENT_TAG, "max");
  return NextResponse.json({ success: true, status: "PUBLISHED" });
});

