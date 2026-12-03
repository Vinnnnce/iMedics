import { AlertTriangle, Database } from "lucide-react";
import { requirePageRole } from "@/lib/guards";
import { requireSectionPage } from "@/lib/superadmin/access";
import { prisma } from "@/lib/prisma";
import { listAdminPages } from "@/lib/cms/store";
import { WebsiteStudio, type StudioAd, type StudioAsset, type StudioPage } from "@/components/superadmin/website-studio";

export const dynamic = "force-dynamic";

export const metadata = { title: "Website Studio — Medic1905" };

export default async function WebsiteStudioPage() {
  const user = await requirePageRole("ADMIN");
  await requireSectionPage(user, "WEBSITE");

  let studioData: { pages: StudioPage[]; assets: StudioAsset[]; ads: StudioAd[] } | null = null;
  try {
    const [pages, assets, ads] = await Promise.all([
      listAdminPages(),
      prisma.siteMediaAsset.findMany({ orderBy: [{ folder: "asc" }, { createdAt: "desc" }], take: 500 }),
      prisma.ad.findMany({ orderBy: [{ placement: "asc" }, { sortOrder: "asc" }, { createdAt: "desc" }], take: 500 }),
    ]);

    const usage = await Promise.all(
      assets.map(async (asset) => ({
        id: asset.id,
        count: (
          await Promise.all([
            prisma.siteSection.count({ where: { imageId: asset.id } }),
            prisma.ad.count({ where: { imageUrl: asset.url } }),
            prisma.newsArticle.count({ where: { coverImageUrl: asset.url } }),
            prisma.podcastEpisode.count({ where: { coverImageUrl: asset.url } }),
          ])
        ).reduce((sum, n) => sum + n, 0),
      })),
    );
    const usageById = new Map(usage.map((u) => [u.id, u.count]));

    const studioPages: StudioPage[] = pages.map((page) => ({
      key: page.key,
      path: page.path,
      title: page.title,
      description: page.description,
      sections: page.sections.map((section) => ({
        id: section.id,
        key: section.key,
        label: section.label,
        type: section.type,
        content: section.content,
        imageId: section.imageId,
        imageUrl: section.imageUrl,
        visible: section.visible,
        scheduledAt: section.scheduledAt,
        isDraft: section.isDraft,
      })),
    }));

    const studioAssets: StudioAsset[] = assets.map((asset) => ({
      id: asset.id,
      url: asset.url,
      title: asset.title,
      altText: asset.altText,
      caption: asset.caption,
      credit: asset.credit,
      folder: asset.folder,
      mimeType: asset.mimeType,
      width: asset.width,
      height: asset.height,
      sizeBytes: asset.sizeBytes,
      usageCount: usageById.get(asset.id) ?? 0,
      createdAt: asset.createdAt.toISOString(),
    }));

    const studioAds: StudioAd[] = ads.map((ad) => ({
      id: ad.id,
      title: ad.title,
      content: ad.content,
      placement: ad.placement,
      audience: ad.audience,
      label: ad.label,
      ctaLabel: ad.ctaLabel,
      imageUrl: ad.imageUrl,
      linkUrl: ad.linkUrl,
      active: ad.active,
      startsAt: ad.startsAt?.toISOString() ?? null,
      endsAt: ad.endsAt?.toISOString() ?? null,
      sortOrder: ad.sortOrder,
      impressions: ad.impressions,
      clicks: ad.clicks,
    }));

    studioData = { pages: studioPages, assets: studioAssets, ads: studioAds };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The CMS tables are not available yet.";
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-5">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="space-y-2">
            <h1 className="text-lg font-semibold">Website Studio is not initialised</h1>
            <p className="text-sm text-muted-foreground">
              The content tables need to be applied to the database before this module can load. Run the
              website CMS migration against the Neon database, then reload this page.
            </p>
            <code className="block overflow-x-auto rounded-lg bg-muted p-3 text-xs">npx prisma migrate deploy</code>
            <p className="text-xs text-muted-foreground">{message}</p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-2xl border border-border p-5 text-sm text-muted-foreground">
          <Database className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          Migration: <code>prisma/migrations/20261203090000_website_cms</code>
        </div>
      </div>
    );
  }
  if (!studioData) return null;
  return <WebsiteStudio pages={studioData.pages} assets={studioData.assets} ads={studioData.ads} />;
}
