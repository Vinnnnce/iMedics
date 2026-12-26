import Link from "next/link";
import { Search, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { searchProviders, discoveryFilterOptions, PROVIDER_TYPES, type ProviderType } from "@/lib/discovery/search";
import { parseCoordinates, parseRadius, RADIUS_OPTIONS } from "@/lib/discovery/geo";
import { DiscoveryResults } from "@/components/discovery/discovery-results";
import { UseMyLocation } from "@/components/discovery/use-my-location";

const PAGE_SIZE = 12;

const TABS: { value: ProviderType | "ALL"; label: string }[] = [
  { value: "ALL", label: "All services" },
  { value: "DOCTOR", label: "Doctors" },
  { value: "HOSPITAL", label: "Hospitals" },
  { value: "LABORATORY", label: "Laboratories" },
  { value: "DIAGNOSTIC_CENTRE", label: "Diagnostic centres" },
  { value: "PHARMACY", label: "Pharmacies" },
];

type Params = Record<string, string | undefined>;

function pick(params: Params, key: string, max = 120): string | undefined {
  const value = params[key]?.trim();
  return value ? value.slice(0, max) : undefined;
}

function hrefFor(params: Params, overrides: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...overrides })) {
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `/patient/find-care?${text}` : "/patient/find-care";
}

const FIELD = "h-11 min-w-0 rounded-lg border border-input bg-background px-3 text-sm";
const SELECT = `${FIELD} w-full`;

export default async function FindCarePage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requirePageRole("PATIENT");
  const raw = await searchParams;

  const type = (PROVIDER_TYPES as readonly string[]).includes(raw.type ?? "")
    ? (raw.type as ProviderType)
    : undefined;
  const coordinates = parseCoordinates(raw.lat, raw.lng);
  const radius = parseRadius(raw.radius);
  const page = Math.max(1, Math.min(500, Number.parseInt(raw.page ?? "1", 10) || 1));
  const language = /^[a-z]{2,3}$/i.test((raw.language ?? "").trim()) ? raw.language!.trim().toLowerCase() : undefined;

  const [patient, catalogue, options] = await Promise.all([
    prisma.patient.findFirst({
      where: { userId: user.id, deletedAt: null },
      select: {
        languagePreferences: {
          select: { languageCode: true, rank: true, requiresInterpreter: true },
          orderBy: { rank: "asc" },
        },
      },
    }),
    prisma.supportedLanguage.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { code: true, name: true },
    }),
    discoveryFilterOptions(type ?? "DOCTOR"),
  ]);

  // Language preferences rank results for this patient only; providers never see them.
  const ranked = await searchProviders({
    type,
    q: pick(raw, "q", 100),
    city: pick(raw, "city"),
    state: pick(raw, "state"),
    country: pick(raw, "country", 2),
    specialty: pick(raw, "specialty"),
    service: pick(raw, "service"),
    language,
    latitude: coordinates?.latitude,
    longitude: coordinates?.longitude,
    radiusKm: radius,
    page,
    pageSize: PAGE_SIZE,
    patientLanguages: patient?.languagePreferences.map((preference) => ({
      code: preference.languageCode,
      rank: preference.rank,
      requiresInterpreter: preference.requiresInterpreter,
    })),
  });

  const hasFilters = Boolean(pick(raw, "q") || pick(raw, "city") || pick(raw, "state") || pick(raw, "specialty") || pick(raw, "service") || language || raw.radius || coordinates);
  const specialties = "specialties" in options ? options.specialties : [];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <header className="space-y-1">
        <p className="text-xs text-muted-foreground">Patient workspace <span aria-hidden="true">/</span> Find care</p>
        <h1 className="text-xl font-semibold tracking-tight">Find healthcare services</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Discover verified doctors, hospitals, laboratories, diagnostic centres and pharmacies. You do not need a
          hospital registration or an existing doctor to use this directory.
        </p>
      </header>

      <nav aria-label="Provider categories" className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const active = (tab.value === "ALL" && !type) || tab.value === type;
          return (
            <Link
              key={tab.value}
              href={hrefFor(raw, { type: tab.value === "ALL" ? undefined : tab.value, page: undefined })}
              aria-current={active ? "page" : undefined}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${active ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-accent"}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      <form action="/patient/find-care" className="space-y-4 rounded-xl border border-border/80 bg-card p-4">
        {type && <input type="hidden" name="type" value={type} />}
        {coordinates && (
          <>
            <input type="hidden" name="lat" value={coordinates.latitude} />
            <input type="hidden" name="lng" value={coordinates.longitude} />
          </>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="discovery-q">Search by name, specialty or service</label>
          <input
            id="discovery-q"
            name="q"
            defaultValue={pick(raw, "q", 100)}
            placeholder="Search by provider name, specialty or service"
            className={`${FIELD} flex-1`}
          />
          <button className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90">
            <Search className="h-4 w-4" aria-hidden="true" /> Search
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="discovery-city" className="mb-1 block text-xs font-medium">City or area</label>
            <input id="discovery-city" name="city" defaultValue={pick(raw, "city")} placeholder="e.g. Amsterdam" className={SELECT} />
          </div>
          <div>
            <label htmlFor="discovery-state" className="mb-1 block text-xs font-medium">State or region</label>
            <input id="discovery-state" name="state" defaultValue={pick(raw, "state")} placeholder="Optional" className={SELECT} />
          </div>
          <div>
            <label htmlFor="discovery-country" className="mb-1 block text-xs font-medium">Country code</label>
            <input id="discovery-country" name="country" defaultValue={pick(raw, "country", 2)} placeholder="e.g. NL" maxLength={2} className={SELECT} />
          </div>
          <div>
            <label htmlFor="discovery-radius" className="mb-1 block text-xs font-medium">Distance</label>
            <select id="discovery-radius" name="radius" defaultValue={raw.radius ?? ""} className={SELECT}>
              <option value="">Any distance</option>
              {RADIUS_OPTIONS.map((option) => <option key={option} value={option}>Within {option} km</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="discovery-specialty" className="mb-1 block text-xs font-medium">Specialty or department</label>
            <input id="discovery-specialty" name="specialty" defaultValue={pick(raw, "specialty")} list="discovery-specialties" placeholder="e.g. Cardiology" className={SELECT} />
            <datalist id="discovery-specialties">
              {specialties.map((name) => <option key={name} value={name} />)}
            </datalist>
          </div>
          <div>
            <label htmlFor="discovery-service" className="mb-1 block text-xs font-medium">Service or test</label>
            <input id="discovery-service" name="service" defaultValue={pick(raw, "service")} placeholder="e.g. MRI, full blood count" className={SELECT} />
          </div>
          <div>
            <label htmlFor="discovery-language" className="mb-1 block text-xs font-medium">Consultation language</label>
            <select id="discovery-language" name="language" defaultValue={language ?? ""} className={SELECT}>
              <option value="">Any language</option>
              {catalogue.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            {hasFilters ? (
              <Link href="/patient/find-care" className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-accent">
                Clear filters
              </Link>
            ) : <span className="hidden sm:block" />}
          </div>
        </div>

        <UseMyLocation params={raw} />
      </form>

      {coordinates && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <span>
            Searching near your current area{radius ? ` within ${radius} km` : ""}. Your exact location is not shown to
            providers or stored on your profile.
          </span>
          <Link href={hrefFor(raw, { lat: undefined, lng: undefined, radius: undefined })} className="font-semibold underline">
            Change location
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {ranked.total} verified {ranked.total === 1 ? "provider" : "providers"}
          {ranked.limited ? " (showing a subset — refine your search for more)" : ""}
        </p>
        {patient?.languagePreferences.length ? (
          <p className="text-xs text-muted-foreground">
            Results are ranked using your saved consultation languages.
          </p>
        ) : (
          <Link href="/patient/languages" className="text-xs font-semibold underline">
            Set your consultation languages
          </Link>
        )}
      </div>

      <DiscoveryResults results={ranked.results} />

      {ranked.total > PAGE_SIZE && (
        <nav aria-label="Search result pages" className="flex items-center justify-between gap-2">
          {page > 1 ? (
            <Link href={hrefFor(raw, { page: String(page - 1) })} className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent">
              Previous
            </Link>
          ) : <span />}
          <span className="text-xs text-muted-foreground">Page {page}</span>
          {ranked.hasMore ? (
            <Link href={hrefFor(raw, { page: String(page + 1) })} className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent">
              Next
            </Link>
          ) : <span />}
        </nav>
      )}

      <p className="flex items-start gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        Only verified providers are listed. Verification confirms registration and facility status; it is not a
        recommendation or a clinical assessment. Published fees, services and availability are set by each provider.
      </p>
    </div>
  );
}
