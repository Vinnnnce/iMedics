"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Check, ChevronRight, Eye, EyeOff, ImagePlus, Layers, Loader2,
  Megaphone, Monitor, Save, Smartphone, Trash2, UploadCloud,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { z } from "zod";

const editableTeamMember = z.object({
  name: z.string(),
  role: z.string(),
  biography: z.string(),
  photoUrl: z.string(),
});

export interface StudioSection {
  id: string;
  key: string;
  label: string;
  type: string;
  content: Record<string, string>;
  imageId: string | null;
  imageUrl: string | null;
  visible: boolean;
  scheduledAt: string | null;
  isDraft: boolean;
}

export interface StudioPage {
  key: string;
  path: string;
  title: string;
  description: string;
  sections: StudioSection[];
}

export interface StudioAsset {
  id: string;
  url: string;
  title: string;
  altText: string;
  caption: string | null;
  credit: string | null;
  folder: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  sizeBytes: number | null;
  usageCount: number;
  createdAt: string;
}

export interface StudioAd {
  id: string;
  title: string;
  content: string;
  placement: string;
  audience: string | null;
  label: string | null;
  ctaLabel: string | null;
  imageUrl: string | null;
  linkUrl: string | null;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  impressions: number;
  clicks: number;
}

const FIELD_LABELS: Record<string, string> = {
  eyebrow: "Eyebrow",
  heading: "Heading",
  subheading: "Subheading",
  body: "Body copy",
  description: "Description",
  label: "Label",
  primaryLabel: "Primary button",
  primaryHref: "Primary link",
  secondaryLabel: "Secondary button",
  secondaryHref: "Secondary link",
  ctaLabel: "Button label",
  ctaHref: "Button link",
  imageUrl: "Image URL",
  imageAlt: "Image description (alt text)",
  card1Title: "Card 1 title",
  card1Description: "Card 1 description",
  card2Title: "Card 2 title",
  card2Description: "Card 2 description",
  card3Title: "Card 3 title",
  card3Description: "Card 3 description",
};

const PLACEMENTS = [
  ["NAVBAR_SERVICES", "Header · Services menu"],
  ["NAVBAR_PLATFORM", "Header · Platform menu"],
  ["NAVBAR_RESOURCES", "Header · Resources menu"],
  ["NAVBAR_ABOUT", "Header · About menu"],
  ["LOGIN", "Login page"],
  ["SIGNUP", "Sign-up page"],
  ["SIDEBAR_PATIENT", "Patient sidebar"],
  ["SIDEBAR_DOCTOR", "Doctor sidebar"],
  ["SIDEBAR_FACILITY", "Facility sidebar"],
  ["FOOTER", "Footer"],
  ["HOMEPAGE_CAROUSEL", "Homepage carousel"],
  ["HOMEPAGE_BANNER", "Homepage banner"],
  ["SIDEBAR", "Legacy sidebar"],
  ["DASHBOARD", "Legacy dashboard"],
] as const;

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

export function WebsiteStudio({
  pages: initialPages,
  assets: initialAssets,
  ads: initialAds,
}: {
  pages: StudioPage[];
  assets: StudioAsset[];
  ads: StudioAd[];
}) {
  const [tab, setTab] = useState<"pages" | "media" | "campaigns">("pages");
  const [pages, setPages] = useState(initialPages);
  const [assets, setAssets] = useState(initialAssets);
  const [ads, setAds] = useState(initialAds);
  const [selectedKey, setSelectedKey] = useState(initialPages[0]?.key ?? "");
  const [preview, setPreview] = useState<"desktop" | "mobile">("desktop");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const router = useRouter();
  const selected = pages.find((page) => page.key === selectedKey);

  function updateSection(key: string, patch: Partial<StudioSection>) {
    setPages((current) =>
      current.map((page) =>
        page.key !== selectedKey
          ? page
          : { ...page, sections: page.sections.map((s) => (s.key === key ? { ...s, ...patch } : s)) },
      ),
    );
  }

  async function save(action: "SAVE" | "PUBLISH") {
    if (!selected) return;
    setBusy(action);
    setNotice(null);
    try {
      await jsonFetch(`/api/admin/website/pages/${selected.key}`, {
        method: "PATCH",
        body: JSON.stringify({
          action,
          sections: selected.sections.map((s) => ({
            key: s.key,
            content: s.content,
            visible: s.visible,
            imageId: s.imageId,
            scheduledAt: s.scheduledAt,
          })),
        }),
      });
      setPages((current) =>
        current.map((page) =>
          page.key === selected.key
            ? { ...page, sections: page.sections.map((s) => ({ ...s, isDraft: false })) }
            : page,
        ),
      );
      setNotice({ tone: "ok", text: action === "PUBLISH" ? "Published. The live site is updating now." : "Draft saved." });
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Website Studio</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Edit supported page content, manage the image library and control promotional placements — without a deployment.
          </p>
        </div>
        <div className="flex rounded-full border border-border bg-muted/40 p-1" role="tablist" aria-label="Website Studio sections">
          {([
            ["pages", "Pages", Layers],
            ["media", "Media library", ImagePlus],
            ["campaigns", "Promotions", Megaphone],
          ] as const).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
                tab === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={cn(
            "flex items-start gap-2 rounded-xl border px-3 py-2 text-sm",
            notice.tone === "ok" ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700" : "border-destructive/30 bg-destructive/5 text-destructive",
          )}
        >
          {notice.tone === "ok" ? <Check className="mt-0.5 size-4" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-4" aria-hidden="true" />}
          {notice.text}
        </div>
      )}

      {tab === "pages" && (
        <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav aria-label="Website pages" className="space-y-1">
            {pages.map((page) => (
              <button
                key={page.key}
                type="button"
                onClick={() => setSelectedKey(page.key)}
                aria-current={page.key === selectedKey ? "true" : undefined}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  page.key === selectedKey ? "bg-foreground text-background" : "hover:bg-muted",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{page.title}</span>
                  <span className={cn("block truncate text-xs", page.key === selectedKey ? "text-background/70" : "text-muted-foreground")}>{page.path}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 opacity-60" aria-hidden="true" />
              </button>
            ))}
          </nav>

          {selected ? (
            <div className="min-w-0 space-y-4">
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="text-sm font-semibold">{selected.title}</p>
                    <p className="text-xs text-muted-foreground">{selected.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button asChild variant="outline" size="sm">
                      <a href={selected.path} target="_blank" rel="noreferrer"><Eye className="mr-1.5 size-4" />Open live page</a>
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => save("SAVE")} disabled={busy !== null}>
                      {busy === "SAVE" ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Save className="mr-1.5 size-4" />}Save draft
                    </Button>
                    <Button size="sm" onClick={() => save("PUBLISH")} disabled={busy !== null}>
                      {busy === "PUBLISH" ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <UploadCloud className="mr-1.5 size-4" />}Publish
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Preview follows the section values as you type.</p>
                <div className="flex rounded-full border border-border p-1">
                  <button type="button" aria-label="Desktop preview" aria-pressed={preview === "desktop"} onClick={() => setPreview("desktop")} className={cn("rounded-full p-1.5", preview === "desktop" && "bg-muted")}><Monitor className="size-4" /></button>
                  <button type="button" aria-label="Mobile preview" aria-pressed={preview === "mobile"} onClick={() => setPreview("mobile")} className={cn("rounded-full p-1.5", preview === "mobile" && "bg-muted")}><Smartphone className="size-4" /></button>
                </div>
              </div>

              <div className={cn("grid gap-4", preview === "desktop" ? "xl:grid-cols-[minmax(0,1fr)_20rem]" : "")}>
                <div className="space-y-3">
                  {selected.sections.map((section) => (
                    <SectionEditor
                      key={section.key}
                      section={section}
                      isTeam={selected.key === "team" && section.key === "members"}
                      assets={assets}
                      onChange={(patch) => updateSection(section.key, patch)}
                    />
                  ))}
                </div>
                <SectionPreview page={selected} device={preview} />
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No pages are registered.</p>
          )}
        </div>
      )}

      {tab === "media" && (
        <MediaLibrary
          assets={assets}
          setAssets={setAssets}
          onError={(text) => setNotice({ tone: "error", text })}
          onOk={(text) => setNotice({ tone: "ok", text })}
        />
      )}

      {tab === "campaigns" && (
        <Campaigns ads={ads} setAds={setAds} assets={assets} onError={(text) => setNotice({ tone: "error", text })} onOk={(text) => setNotice({ tone: "ok", text })} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function pretty(key: string) {
  return FIELD_LABELS[key] ?? key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

function SectionEditor({
  section,
  assets,
  onChange,
  isTeam,
}: {
  section: StudioSection;
  assets: StudioAsset[];
  onChange: (patch: Partial<StudioSection>) => void;
  isTeam: boolean;
}) {
  const [open, setOpen] = useState(true);
  const longFields = new Set(["subheading", "body", "description", "card1Description", "card2Description", "card3Description"]);

  return (
    <Card className={cn("overflow-hidden", !section.visible && "opacity-60")}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <button type="button" className="flex min-w-0 items-center gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <ChevronRight className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{section.label}</span>
            <span className="block text-xs text-muted-foreground">{section.type.replaceAll("_", " ").toLowerCase()}</span>
          </span>
        </button>
        <div className="flex items-center gap-2">
          {section.isDraft && <Badge variant="outline" className="border-amber-500/40 text-amber-700">Draft changes</Badge>}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange({ visible: !section.visible })}
            aria-label={section.visible ? "Hide section" : "Show section"}
          >
            {section.visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          </Button>
        </div>
      </div>

      {open && (
        <CardContent className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(section.content)
              .filter(([key]) => key !== "imageUrl" && key !== "imageAlt" && !(isTeam && key === "members"))
              .map(([key, value]) => (
                <label key={key} className={cn("block space-y-1.5", longFields.has(key) && "sm:col-span-2")}>
                  <span className="text-xs font-medium text-muted-foreground">{pretty(key)}</span>
                  {longFields.has(key) ? (
                    <Textarea
                      value={value}
                      rows={3}
                      onChange={(event) => onChange({ content: { ...section.content, [key]: event.target.value } })}
                    />
                  ) : (
                    <Input
                      value={value}
                      onChange={(event) => onChange({ content: { ...section.content, [key]: event.target.value } })}
                    />
                  )}
                </label>
              ))}
          </div>

          {isTeam && <TeamMembersEditor value={section.content.members} onChange={(members) => onChange({ content: { ...section.content, members } })} />}

          {!isTeam && (
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Image from library</span>
              <select
                value={section.imageId ?? ""}
                onChange={(event) => {
                  const asset = assets.find((a) => a.id === event.target.value);
                  onChange({ imageId: event.target.value || null, imageUrl: asset?.url ?? null });
                }}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="">No library image</option>
                {assets.map((asset) => (
                  <option key={asset.id} value={asset.id}>{asset.title} · {asset.folder}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Image description (alt text)</span>
              <Input
                value={section.content.imageAlt ?? ""}
                onChange={(event) => onChange({ content: { ...section.content, imageAlt: event.target.value } })}
              />
            </label>
          </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function TeamMembersEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  let members: z.infer<typeof editableTeamMember>[];
  try {
    members = z.array(editableTeamMember).parse(JSON.parse(value));
  } catch {
    return <p role="alert" className="text-sm text-destructive">Team profile data is invalid. Contact an administrator before editing.</p>;
  }
  const update = (index: number, patch: Partial<z.infer<typeof editableTeamMember>>) => {
    onChange(JSON.stringify(members.map((member, i) => i === index ? { ...member, ...patch } : member)));
  };
  return (
    <div className="space-y-4 border-t pt-4">
      {members.map((member, index) => (
        <fieldset key={index} className="space-y-3 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Member {index + 1}</legend>
          <label className="block space-y-1 text-sm">Name<Input value={member.name} maxLength={120} onChange={(e) => update(index, { name: e.target.value })} /></label>
          <label className="block space-y-1 text-sm">Role<Input value={member.role} maxLength={120} onChange={(e) => update(index, { role: e.target.value })} /></label>
          <label className="block space-y-1 text-sm">Biography<Textarea value={member.biography} maxLength={1000} onChange={(e) => update(index, { biography: e.target.value })} /></label>
          <label className="block space-y-1 text-sm">Photo URL (local or HTTPS)<Input value={member.photoUrl} maxLength={1000} onChange={(e) => update(index, { photoUrl: e.target.value })} /></label>
          <Button type="button" variant="outline" onClick={() => onChange(JSON.stringify(members.filter((_, i) => i !== index)))}>Remove member {index + 1}</Button>
        </fieldset>
      ))}
      <Button type="button" variant="outline" onClick={() => onChange(JSON.stringify([...members, { name: "", role: "", biography: "", photoUrl: "" }]))}>Add team member</Button>
      <p className="text-xs text-muted-foreground">Profiles have a combined limit of 4,000 characters. Add only information approved for publication.</p>
    </div>
  );
}

function SectionPreview({ page, device }: { page: StudioPage; device: "desktop" | "mobile" }) {
  const hero = page.sections.find((s) => s.type === "HERO" && s.visible);
  const heading = hero?.content.heading || page.title;
  const sub = hero?.content.subheading || page.description;
  const image = hero?.imageUrl ?? page.sections.find((s) => s.imageUrl)?.imageUrl;
  return (
    <div className="xl:sticky xl:top-24 xl:self-start">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Live preview</p>
      <div className={cn("mx-auto overflow-hidden rounded-2xl border border-border bg-background shadow-sm transition-all", device === "mobile" ? "max-w-[19rem]" : "")}>
        <div className="flex items-center gap-1.5 border-b border-border bg-muted/40 px-3 py-2">
          <span className="size-2 rounded-full bg-rose-400" /><span className="size-2 rounded-full bg-amber-400" /><span className="size-2 rounded-full bg-emerald-400" />
          <span className="ml-2 truncate rounded bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">{page.path}</span>
        </div>
        <div className={cn("space-y-3 p-4", device === "mobile" && "p-3")}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-tight">Medic1905</span>
            <span className="h-5 w-14 rounded-full bg-muted" />
          </div>
          {image && (
            <div className="relative aspect-video overflow-hidden rounded-xl bg-muted">
              <Image src={image} alt="" fill sizes="320px" className="object-cover" unoptimized />
            </div>
          )}
          <h3 className={cn("font-bold leading-tight tracking-tight", device === "mobile" ? "text-lg" : "text-2xl")}>{heading}</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">{sub}</p>
          <div className="flex gap-2">
            <span className="rounded-full bg-foreground px-3 py-1.5 text-[10px] font-semibold text-background">{hero?.content.primaryLabel || "Get started"}</span>
            {hero?.content.secondaryLabel && <span className="rounded-full border border-border px-3 py-1.5 text-[10px] font-semibold">{hero.content.secondaryLabel}</span>}
          </div>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">Approximate preview. Publish, then open the live page to confirm the full layout.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function MediaLibrary({
  assets,
  setAssets,
  onError,
  onOk,
}: {
  assets: StudioAsset[];
  setAssets: (assets: StudioAsset[]) => void;
  onError: (text: string) => void;
  onOk: (text: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("All");
  const folders = useMemo(() => ["All", ...Array.from(new Set(assets.map((a) => a.folder))).sort()], [assets]);
  const visible = assets.filter(
    (asset) =>
      (folder === "All" || asset.folder === folder) &&
      (asset.title + asset.altText + asset.folder).toLowerCase().includes(query.toLowerCase()),
  );

  async function refresh() {
    const data = await jsonFetch<{ assets: StudioAsset[] }>("/api/admin/website/media");
    setAssets(data.assets);
  }

  async function upload(file: File) {
    setUploading(true);
    onError("");
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Use a JPG, PNG or WebP image.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Images must be 5MB or smaller.");
      const presign = await jsonFetch<{ uploadUrl: string; key: string; headers: Record<string, string> }>(
        "/api/admin/media",
        { method: "POST", body: JSON.stringify({ fileName: file.name, mimeType: file.type, sizeBytes: file.size }) },
      );
      const put = await fetch(presign.uploadUrl, { method: "PUT", headers: presign.headers, body: file });
      if (!put.ok) throw new Error("Upload failed. Please try again.");
      const confirmed = await jsonFetch<{ url: string; key: string }>("/api/admin/media/confirm", {
        method: "POST",
        body: JSON.stringify({ key: presign.key }),
      });
      const dimensions = await new Promise<{ width: number; height: number }>((resolve) => {
        const img = new window.Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve({ width: 0, height: 0 });
        img.src = confirmed.url;
      });
      await jsonFetch("/api/admin/website/media", {
        method: "POST",
        body: JSON.stringify({
          url: confirmed.url,
          key: confirmed.key,
          title: file.name.replace(/\.[^.]+$/, ""),
          altText: file.name.replace(/[-_]/g, " ").replace(/\.[^.]+$/, ""),
          folder: folder === "All" ? "General" : folder,
          mimeType: file.type,
          width: dimensions.width || null,
          height: dimensions.height || null,
          sizeBytes: file.size,
        }),
      });
      await refresh();
      onOk("Image uploaded and added to the library.");
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">Central media library</p>
            <p className="text-xs text-muted-foreground">One asset can be reused across pages, promotions and adverts. Used assets cannot be deleted.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search images" className="w-44" aria-label="Search images" />
            <select value={folder} onChange={(e) => setFolder(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-2 text-sm" aria-label="Filter by folder">
              {folders.map((f) => <option key={f}>{f}</option>)}
            </select>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); }}
            />
            <Button size="sm" onClick={() => inputRef.current?.click()} disabled={uploading}>
              {uploading ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <UploadCloud className="mr-1.5 size-4" />}
              Upload image
            </Button>
          </div>
        </CardContent>
      </Card>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <ImagePlus className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium">No images yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Upload a JPG, PNG or WebP up to 5MB to get started.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((asset) => <AssetCard key={asset.id} asset={asset} onChanged={refresh} onError={onError} onOk={onOk} />)}
        </div>
      )}
    </div>
  );
}

function AssetCard({
  asset,
  onChanged,
  onError,
  onOk,
}: {
  asset: StudioAsset;
  onChanged: () => Promise<void>;
  onError: (text: string) => void;
  onOk: (text: string) => void;
}) {
  const [title, setTitle] = useState(asset.title);
  const [altText, setAltText] = useState(asset.altText);
  const [folder, setFolder] = useState(asset.folder);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await jsonFetch("/api/admin/website/media", {
        method: "PATCH",
        body: JSON.stringify({ id: asset.id, title, altText, folder }),
      });
      await onChanged();
      onOk("Image details saved.");
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${asset.title}"? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await jsonFetch("/api/admin/website/media", { method: "DELETE", body: JSON.stringify({ id: asset.id }) });
      await onChanged();
      onOk("Image deleted.");
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="relative aspect-video bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={asset.url} alt={asset.altText} className="h-full w-full object-cover" loading="lazy" />
        <span className="absolute right-2 top-2 rounded-full bg-background/95 px-2 py-0.5 text-[10px] font-semibold shadow-sm">
          {asset.usageCount === 0 ? "Unused" : `Used ${asset.usageCount}×`}
        </span>
      </div>
      <CardContent className="space-y-2 p-3">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Image title" />
        <Input value={altText} onChange={(e) => setAltText(e.target.value)} aria-label="Alt text" placeholder="Describe the image for screen readers" />
        <div className="flex items-center gap-2">
          <Input value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder" className="h-8" />
          <span className="whitespace-nowrap text-[10px] text-muted-foreground">{asset.width && asset.height ? `${asset.width}×${asset.height}` : ""}</span>
        </div>
        <div className="flex justify-between gap-2 pt-1">
          <Button size="sm" variant="outline" onClick={save} disabled={busy}>{busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}<span className="ml-1.5">Save</span></Button>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={remove} disabled={busy || asset.usageCount > 0} title={asset.usageCount > 0 ? "Replace this image everywhere before deleting" : "Delete image"}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------

const EMPTY_AD: StudioAd = {
  id: "", title: "", content: "", placement: "NAVBAR_SERVICES", audience: "PUBLIC",
  label: "", ctaLabel: "Learn more", imageUrl: "", linkUrl: "", active: true,
  startsAt: null, endsAt: null, sortOrder: 0, impressions: 0, clicks: 0,
};

function Campaigns({
  ads,
  setAds,
  assets,
  onError,
  onOk,
}: {
  ads: StudioAd[];
  setAds: (ads: StudioAd[]) => void;
  assets: StudioAsset[];
  onError: (text: string) => void;
  onOk: (text: string) => void;
}) {
  const [draft, setDraft] = useState<StudioAd>(EMPTY_AD);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("All");
  const placements = useMemo(() => ["All", ...Array.from(new Set(ads.map((a) => a.placement)))], [ads]);
  const visible = ads.filter((ad) => filter === "All" || ad.placement === filter);

  async function refresh() {
    const data = await jsonFetch<{ ads: StudioAd[] }>("/api/admin/ads");
    setAds(data.ads);
  }

  async function save() {
    if (!draft.title.trim() || !draft.content.trim()) { onError("A title and description are required."); return; }
    setBusy(true);
    try {
      const payload = {
        title: draft.title, content: draft.content, placement: draft.placement,
        audience: draft.audience || "PUBLIC", label: draft.label, ctaLabel: draft.ctaLabel,
        imageUrl: draft.imageUrl, linkUrl: draft.linkUrl, active: draft.active,
        startsAt: draft.startsAt ? new Date(draft.startsAt).toISOString() : null,
        endsAt: draft.endsAt ? new Date(draft.endsAt).toISOString() : null,
        sortOrder: Number(draft.sortOrder) || 0,
      };
      if (draft.id) await jsonFetch("/api/admin/ads", { method: "PATCH", body: JSON.stringify({ id: draft.id, ...payload }) });
      else await jsonFetch("/api/admin/ads", { method: "POST", body: JSON.stringify(payload) });
      await refresh();
      setDraft(EMPTY_AD);
      onOk(draft.id ? "Promotion updated." : "Promotion created.");
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(ad: StudioAd) {
    try {
      await jsonFetch("/api/admin/ads", { method: "PATCH", body: JSON.stringify({ id: ad.id, active: !ad.active }) });
      await refresh();
    } catch (error) {
      onError((error as Error).message);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">Promotional placements</p>
            <p className="text-xs text-muted-foreground">First-party announcements and clearly labelled partner promotions. No clinical targeting.</p>
          </div>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-2 text-sm" aria-label="Filter by placement">
            {placements.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No promotions in this placement. The site shows its built-in first-party message until one is published.
          </div>
        ) : (
          visible.map((ad) => {
            const ctr = ad.impressions > 0 ? ((ad.clicks / ad.impressions) * 100).toFixed(1) : "—";
            return (
              <Card key={ad.id}>
                <CardContent className="flex gap-3 p-3">
                  <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {ad.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={ad.imageUrl} alt="" className="h-full w-full object-cover" />
                    ) : <Megaphone className="absolute inset-0 m-auto size-5 text-muted-foreground" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold">{ad.title}</p>
                      <Badge variant="outline">{ad.placement.replaceAll("_", " ").toLowerCase()}</Badge>
                      {!ad.active && <Badge variant="outline" className="text-muted-foreground">Paused</Badge>}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{ad.content}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{ad.impressions.toLocaleString()} impressions · {ad.clicks.toLocaleString()} clicks · {ctr}{ctr !== "—" ? "%" : ""} CTR</p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setDraft({ ...ad, startsAt: ad.startsAt?.slice(0, 16) ?? null, endsAt: ad.endsAt?.slice(0, 16) ?? null })}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => toggle(ad)}>{ad.active ? "Pause" : "Resume"}</Button>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      <Card className="h-fit xl:sticky xl:top-24">
        <CardContent className="space-y-3 p-4">
          <p className="text-sm font-semibold">{draft.id ? "Edit promotion" : "New promotion"}</p>
          <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Title</span><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
          <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Description</span><Textarea rows={3} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} /></label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Placement</span>
            <select value={draft.placement} onChange={(e) => setDraft({ ...draft, placement: e.target.value })} className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm">
              {PLACEMENTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Audience</span>
              <select value={draft.audience ?? "PUBLIC"} onChange={(e) => setDraft({ ...draft, audience: e.target.value })} className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm">
                {["PUBLIC", "PATIENT", "DOCTOR", "FACILITY"].map((a) => <option key={a}>{a}</option>)}
              </select>
            </label>
            <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Label</span><Input value={draft.label ?? ""} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="New" /></label>
          </div>
          <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Destination</span><Input value={draft.linkUrl ?? ""} onChange={(e) => setDraft({ ...draft, linkUrl: e.target.value })} placeholder="/pricing or https://…" /></label>
          <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">CTA label</span><Input value={draft.ctaLabel ?? ""} onChange={(e) => setDraft({ ...draft, ctaLabel: e.target.value })} /></label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Image</span>
            <select value={draft.imageUrl ?? ""} onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })} className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm">
              <option value="">No image</option>
              {assets.map((asset) => <option key={asset.id} value={asset.url}>{asset.title}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Starts</span><Input type="datetime-local" value={draft.startsAt ?? ""} onChange={(e) => setDraft({ ...draft, startsAt: e.target.value || null })} /></label>
            <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Ends</span><Input type="datetime-local" value={draft.endsAt ?? ""} onChange={(e) => setDraft({ ...draft, endsAt: e.target.value || null })} /></label>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />Active</label>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={save} disabled={busy}>{busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Save className="mr-1.5 size-4" />}{draft.id ? "Save changes" : "Create promotion"}</Button>
            {draft.id && <Button variant="outline" onClick={() => setDraft(EMPTY_AD)}>Cancel</Button>}
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">Promotions never receive patient data and never use diagnoses or health records for targeting. Emergency pages and clinical workflows are excluded from paid placements.</p>
        </CardContent>
      </Card>
    </div>
  );
}
