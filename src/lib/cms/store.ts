import { unstable_cache } from "next/cache";
import type { AdPlacement, SiteSectionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pageDefinition, SITE_PAGES, withDefaults, text } from "./registry";
import {
  defaultPromotion,
  safeHref,
  type Promotion,
  type PromoSlot,
} from "./promotions";

/** One tag covers all public CMS output; every publish revalidates it. */
export const SITE_CONTENT_TAG = "site-content";

export interface PublicSection {
  key: string;
  label: string;
  type: SiteSectionType;
  content: Record<string, string>;
  imageUrl: string | null;
  imageAlt: string;
  visible: boolean;
}

export type PublicPage = Record<string, PublicSection>;

const EMPTY_PAGE: PublicPage = {};

/** Registry defaults for a page, used when the database is empty or unavailable. */
function defaultPage(key: string): PublicPage {
  const definition = pageDefinition(key);
  if (!definition) return EMPTY_PAGE;
  return Object.fromEntries(
    definition.sections.map((section) => [
      section.key,
      {
        key: section.key,
        label: section.label,
        type: section.type,
        content: section.defaultContent,
        imageUrl: text(section.defaultContent, "imageUrl") || null,
        imageAlt: text(section.defaultContent, "imageAlt"),
        visible: true,
      } satisfies PublicSection,
    ]),
  );
}

async function loadPublicPage(key: string): Promise<PublicPage> {
  const page = await prisma.sitePage.findUnique({
    where: { key },
    select: {
      status: true,
      sections: {
        orderBy: { sortOrder: "asc" },
        select: {
          key: true,
          label: true,
          type: true,
          content: true,
          publishedContent: true,
          visible: true,
          image: { select: { url: true, altText: true } },
        },
      },
    },
  });
  if (!page || page.status !== "PUBLISHED" || page.sections.length === 0) return defaultPage(key);

  const definition = pageDefinition(key);
  const sections: PublicPage = { ...defaultPage(key) };
  for (const section of page.sections) {
    const defaults = definition?.sections.find((s) => s.key === section.key)?.defaultContent ?? {};
    const content = withDefaults(defaults, section.publishedContent ?? section.content);
    if (content.imageUrl && !section.image) {
      // A URL typed into the editor is kept only when it is a local path or https.
      content.imageUrl = safeHref(content.imageUrl, "");
    }
    sections[section.key] = {
      key: section.key,
      label: section.label,
      type: section.type,
      content,
      imageUrl: section.image?.url ?? (content.imageUrl || null),
      imageAlt: section.image?.altText || text(content, "imageAlt"),
      visible: section.visible,
    };
  }
  return sections;
}

/** Cached, failure-tolerant page content. A database outage renders defaults. */
export async function getPublicPage(key: string): Promise<PublicPage> {
  try {
    return await unstable_cache(() => loadPublicPage(key), ["site-page-v2", key], {
      revalidate: 120,
      tags: [SITE_CONTENT_TAG],
    })();
  } catch {
    return defaultPage(key);
  }
}

/** Convenience: a single section's live content, or registry defaults. */
export async function getPublicSection(key: string, sectionKey: string): Promise<PublicSection | null> {
  const page = await getPublicPage(key);
  const section = page[sectionKey];
  return section && section.visible ? section : null;
}

function scheduledNow(now: Date) {
  return {
    AND: [
      { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
      { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
    ],
  };
}

const PROMO_SELECT = {
  id: true,
  title: true,
  content: true,
  imageUrl: true,
  linkUrl: true,
  label: true,
  ctaLabel: true,
} as const;

/**
 * The active promotion for a slot. Audience targeting is additive: an ad with
 * no audience shows to everyone, otherwise it must match the viewer's audience.
 * Advertisements never query or receive clinical data.
 */
export async function getPromotion(slot: PromoSlot, audience: string | null = null): Promise<Promotion> {
  const fallback = defaultPromotion(slot);
  try {
    const ad = await prisma.ad.findFirst({
      where: {
        active: true,
        placement: slot as AdPlacement,
        ...scheduledNow(new Date()),
        ...(audience ? { OR: [{ audience: null }, { audience }, { audience: "PUBLIC" }] } : {}),
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: PROMO_SELECT,
    });
    if (!ad || !ad.linkUrl) return fallback;
    return {
      id: ad.id,
      slot,
      label: ad.label,
      title: ad.title,
      content: ad.content,
      ctaLabel: ad.ctaLabel || "Learn more",
      href: safeHref(ad.linkUrl, fallback.href),
      imageUrl: ad.imageUrl,
      house: false,
    };
  } catch {
    return fallback;
  }
}

/** Public slots the header and sidebars may request. */
export const PUBLIC_SLOTS: readonly PromoSlot[] = [
  "NAVBAR_SERVICES", "NAVBAR_PLATFORM", "NAVBAR_RESOURCES", "NAVBAR_ABOUT",
  "LOGIN", "SIGNUP", "SIDEBAR_PATIENT", "SIDEBAR_DOCTOR", "SIDEBAR_FACILITY", "FOOTER",
];

// ---------------------------------------------------------------------------
// Admin reads
// ---------------------------------------------------------------------------

export interface AdminSectionRow {
  id: string;
  key: string;
  label: string;
  type: SiteSectionType;
  content: Record<string, string>;
  imageId: string | null;
  imageUrl: string | null;
  visible: boolean;
  sortOrder: number;
  scheduledAt: string | null;
  publishedAt: string | null;
  isDraft: boolean;
}

export interface AdminPageRow {
  key: string;
  path: string;
  title: string;
  description: string;
  sections: AdminSectionRow[];
}

/** Ensure every registry page and section has a row before an edit is saved. */
export async function ensurePageRows(key: string) {
  const definition = pageDefinition(key);
  if (!definition) throw new Error("Unknown page");
  const page = await prisma.sitePage.upsert({
    where: { key },
    update: {},
    create: {
      key,
      path: definition.path,
      title: definition.title,
      description: definition.description,
      sortOrder: SITE_PAGES.findIndex((p) => p.key === key),
    },
    select: { id: true },
  });
  await prisma.$transaction(
    definition.sections.map((section, index) =>
      prisma.siteSection.upsert({
        where: { pageId_key: { pageId: page.id, key: section.key } },
        update: {},
        create: {
          pageId: page.id,
          key: section.key,
          label: section.label,
          type: section.type,
          content: section.defaultContent,
          publishedContent: section.defaultContent,
          publishedAt: new Date(),
          sortOrder: index,
        },
      }),
    ),
  );
  return page.id;
}

export async function listAdminPages(): Promise<AdminPageRow[]> {
  const stored = await prisma.sitePage.findMany({
    include: { sections: { orderBy: { sortOrder: "asc" }, include: { image: true } } },
  });
  const byKey = new Map(stored.map((page) => [page.key, page]));
  return SITE_PAGES.map((definition) => {
    const page = byKey.get(definition.key);
    const sections: AdminSectionRow[] = definition.sections.map((section, sectionIndex) => {
      const row = page?.sections.find((s) => s.key === section.key);
      const content = withDefaults(section.defaultContent, row?.content);
      return {
        id: row?.id ?? `new:${definition.key}:${section.key}`,
        key: section.key,
        label: row?.label ?? section.label,
        type: row?.type ?? section.type,
        content,
        imageId: row?.imageId ?? null,
        imageUrl: row?.image?.url ?? (content.imageUrl || null),
        visible: row?.visible ?? true,
        sortOrder: row?.sortOrder ?? sectionIndex,
        scheduledAt: row?.scheduledAt?.toISOString() ?? null,
        publishedAt: row?.publishedAt?.toISOString() ?? null,
        isDraft: Boolean(row && JSON.stringify(row.content) !== JSON.stringify(row.publishedContent)),
      };
    });
    return {
      key: definition.key,
      path: definition.path,
      title: definition.title,
      description: definition.description,
      sections,
    };
  }).concat(
    stored
      .filter((page) => !SITE_PAGES.some((definition) => definition.key === page.key))
      .map((page) => ({
        key: page.key,
        path: page.path,
        title: page.title,
        description: page.description ?? "",
        sections: page.sections.map((section) => ({
          id: section.id,
          key: section.key,
          label: section.label,
          type: section.type,
          content: withDefaults({}, section.content),
          imageId: section.imageId,
          imageUrl: section.image?.url ?? null,
          visible: section.visible,
          sortOrder: section.sortOrder,
          scheduledAt: section.scheduledAt?.toISOString() ?? null,
          publishedAt: section.publishedAt?.toISOString() ?? null,
          isDraft: JSON.stringify(section.content) !== JSON.stringify(section.publishedContent),
        })),
      })),
  );
}
