-- Website CMS, media library and advertising placements.
-- Additive only: no existing table, column or relationship is changed or removed.

ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'NAVBAR_SERVICES';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'NAVBAR_PLATFORM';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'NAVBAR_RESOURCES';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'NAVBAR_ABOUT';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'SIGNUP';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'SIDEBAR_PATIENT';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'SIDEBAR_DOCTOR';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'SIDEBAR_FACILITY';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'FOOTER';

CREATE TYPE "SiteSectionType" AS ENUM ('HERO', 'RICH_TEXT', 'CARD_GRID', 'IMAGE_BANNER', 'CTA', 'FAQ', 'STATS', 'LOGO_STRIP');

ALTER TABLE "ads"
  ADD COLUMN IF NOT EXISTS "label" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "cta_label" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "audience" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "impressions" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "clicks" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "ads_placement_audience_active_idx" ON "ads"("placement", "audience", "active");

CREATE TABLE "site_pages" (
  "id" UUID NOT NULL,
  "key" VARCHAR(80) NOT NULL,
  "path" VARCHAR(200) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "description" VARCHAR(500),
  "status" "PublishStatus" NOT NULL DEFAULT 'PUBLISHED',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "site_pages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "site_pages_key_key" ON "site_pages"("key");
CREATE INDEX "site_pages_status_sort_order_idx" ON "site_pages"("status", "sort_order");

CREATE TABLE "site_media_assets" (
  "id" UUID NOT NULL,
  "key" VARCHAR(500) NOT NULL,
  "url" VARCHAR(500) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "alt_text" VARCHAR(300) NOT NULL,
  "caption" VARCHAR(500),
  "credit" VARCHAR(200),
  "folder" VARCHAR(80) NOT NULL DEFAULT 'General',
  "mime_type" VARCHAR(120) NOT NULL,
  "width" INTEGER,
  "height" INTEGER,
  "size_bytes" INTEGER,
  "uploaded_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "site_media_assets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "site_media_assets_key_key" ON "site_media_assets"("key");
CREATE INDEX "site_media_assets_folder_created_at_idx" ON "site_media_assets"("folder", "created_at" DESC);

CREATE TABLE "site_sections" (
  "id" UUID NOT NULL,
  "page_id" UUID NOT NULL,
  "key" VARCHAR(80) NOT NULL,
  "label" VARCHAR(160) NOT NULL,
  "type" "SiteSectionType" NOT NULL,
  "content" JSONB NOT NULL DEFAULT '{}',
  "published_content" JSONB,
  "image_id" UUID,
  "visible" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "scheduled_at" TIMESTAMP(3),
  "published_at" TIMESTAMP(3),
  "updated_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "site_sections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "site_sections_page_id_key_key" ON "site_sections"("page_id", "key");
CREATE INDEX "site_sections_page_id_sort_order_idx" ON "site_sections"("page_id", "sort_order");
ALTER TABLE "site_sections" ADD CONSTRAINT "site_sections_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "site_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_sections" ADD CONSTRAINT "site_sections_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "site_media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "site_content_versions" (
  "id" UUID NOT NULL,
  "page_id" UUID NOT NULL,
  "label" VARCHAR(160) NOT NULL,
  "snapshot" JSONB NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "site_content_versions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "site_content_versions_page_id_created_at_idx" ON "site_content_versions"("page_id", "created_at" DESC);
ALTER TABLE "site_content_versions" ADD CONSTRAINT "site_content_versions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "site_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ad_events" (
  "id" UUID NOT NULL,
  "ad_id" UUID NOT NULL,
  "kind" VARCHAR(16) NOT NULL,
  "placement" "AdPlacement" NOT NULL,
  "device" VARCHAR(16) NOT NULL DEFAULT 'desktop',
  "path" VARCHAR(200),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ad_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ad_events_ad_id_created_at_idx" ON "ad_events"("ad_id", "created_at" DESC);
CREATE INDEX "ad_events_placement_created_at_idx" ON "ad_events"("placement", "created_at" DESC);
