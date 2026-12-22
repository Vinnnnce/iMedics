# Website CMS and navigation promotions

This document describes the website content system added in the
`feat/cms-website-transformation` branch. It is additive: the existing Clerk
authentication, role routing, clinical modules and APIs are unchanged.

## What is managed where

| Area | Managed in | Public surface |
| --- | --- | --- |
| Homepage hero | Super Admin → Website Studio → Pages → Homepage → Hero | `/` |
| About introduction | Website Studio → Pages → About | `/about` |
| Mission statement and values | Website Studio → Pages → Our Mission | `/mission` |
| Public team profiles | Website Studio → Pages → Medic1905 Team | `/team` |
| Images and banners | Website Studio → Media library | Any section or promotion that references an asset |
| Navigation, login, signup and sidebar promotions | Website Studio → Promotions | Public header, `/auth/login`, `/auth/signup`, signed-in sidebar |
| Homepage carousel and banner ads | Existing Admin → Content, or Website Studio → Promotions | `/` |

Pages that are declared in the registry but not yet wired (`pricing`, `contact`,
`emergency`, `login`, `signup`) store drafts and show a preview, but their public
components still use their existing copy. They are marked `wired: false` so the
studio can label them honestly.

## Architecture

- `prisma/schema.prisma` adds `SitePage`, `SiteSection`, `SiteMediaAsset`,
  `SiteContentVersion` and `AdEvent`, plus new `AdPlacement` values.
- `prisma/migrations/20261203090000_website_cms` is additive: it creates tables,
  indexes and foreign keys and extends the placement enum. No existing column,
  table or relation is dropped.
- `src/lib/cms/registry.ts` is the code-side contract. A section is editable only
  if it is declared there; defaults are the copy already used by the site.
- `src/lib/cms/store.ts` reads published content through `unstable_cache` with a
  single `site-content` tag and falls back to registry defaults when the database
  is unavailable, so a CMS outage cannot take the public site down.
- `src/lib/cms/promotions.ts` defines the ten promotional slots, first-party
  fallback messages and `safeHref` (internal paths or HTTPS only).
- `src/lib/cms/track.ts` records anonymous impressions and clicks only after the
  visitor opts into analytics in the cookie preferences panel.

## Publishing, drafts and rollback

`PATCH /api/admin/website/pages/[key]` accepts one of:

```json
{ "action": "SAVE", "section": "hero", "content": { "heading": "…" } }
{ "action": "PUBLISH", "section": "hero", "content": { "heading": "…" } }
{ "action": "ROLLBACK", "versionId": "…" }
```

`SAVE` writes draft content. `PUBLISH` copies the draft into
`publishedContent`, sets the page to `PUBLISHED`, and writes a
`SiteContentVersion` snapshot of the section before the change. `ROLLBACK`
restores a snapshot and publishes it, so restoring always produces another
version rather than destroying history. Every action requires the `WEBSITE`
permission and is audited; Super Admin writes additionally require fresh MFA,
matching the existing console policy.

## Advertising rules

- Advertisements are separate from first-party announcements: the card shows
  "Sponsored" only for paid placements and "From Medic1905" for house messages.
- No clinical or patient data is read, stored or sent. The public promotion
  endpoint returns only active, in-schedule, non-clinical fields, and the event
  endpoint accepts an ad id, event kind, placement, coarse device class and path.
- Promotions never appear inside clinical records, consultation views or
  emergency guidance. Sidebar cards are dismissible and excluded from doctor
  clinical workspaces.
- Links are restricted to internal paths or HTTPS; `javascript:` and plain HTTP
  destinations are discarded.

## Applying the migration

```bash
npx prisma migrate deploy
npx prisma generate
```

Until the migration runs, the Website Studio shows an "not initialised" notice
and the public site continues to render registry defaults.

Team profiles are initially empty. In Website Studio, add each member's name,
role, biography and optional local or HTTPS photo URL, then publish the page.
Only publish information and photographs that the member has agreed to share.
The existing CMS limits the combined team profile data to 4,000 characters.
