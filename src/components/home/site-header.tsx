"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { PublicEntryLink as Link } from "@/components/shared/public-entry-link";
import {
  Building2, ChevronDown, Compass, CreditCard, FlaskConical, FolderOpen, Info, LifeBuoy,
  Mail, Menu, Mic, Moon, Newspaper, Pill, Scan, Siren, Sparkles, Stethoscope, Sun, Users, X,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { IMEDICS_SERVICE_MENU } from "@/lib/home/imedics-home-content";
import { IMEDICS_ICONS } from "@/components/home/imedics-icons";
import { PromoCard } from "@/components/shared/promo-card";
import { defaultPromotion, type Promotion, type PromoSlot } from "@/lib/cms/promotions";
import { trackPromotion } from "@/lib/cms/track";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function BrandMark({ className }: { className?: string }) {
  return (
    <Image
      src="/medic1905-logo.png"
      alt="Medic1905"
      width={465}
      height={180}
      priority
      className={`w-auto dark:rounded-lg dark:bg-white dark:p-1.5 dark:shadow-sm ${className ?? "h-9"}`}
    />
  );
}

interface MenuLink {
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
}

interface MenuDefinition {
  key: string;
  label: string;
  slot: PromoSlot;
  links: MenuLink[];
}

const SERVICES_LINKS: MenuLink[] = IMEDICS_SERVICE_MENU.map((item) => ({
  label: item.label,
  description: item.description,
  href: item.href,
  icon: IMEDICS_ICONS[item.icon],
}));

const MENUS: MenuDefinition[] = [
  {
    key: "services",
    label: "Services",
    slot: "NAVBAR_SERVICES",
    links: SERVICES_LINKS,
  },
  {
    key: "platform",
    label: "Platform",
    slot: "NAVBAR_PLATFORM",
    links: [
      { label: "Electronic case file", description: "Consultations, results and documents in one timeline.", href: "/patient/records", icon: FolderOpen },
      { label: "Doctor workspace", description: "Consults, notes, prescribing and orders in one place.", href: "/doctor/dashboard", icon: Stethoscope },
      { label: "Hospital operations", description: "Departments, beds, staff and referrals.", href: "/hospitals", icon: Building2 },
      { label: "Laboratory", description: "Orders, samples and verified results.", href: "/laboratories", icon: FlaskConical },
      { label: "Imaging & diagnostics", description: "Studies, reports and diagnostic workflows.", href: "/diagnostic-centres", icon: Scan },
      { label: "Pharmacy", description: "Prescriptions, inventory and fulfilment.", href: "/pharmacies", icon: Pill },
      { label: "AI health assistant", description: "Informational guidance, clearly not a diagnosis.", href: "/ai-assistant", icon: Sparkles },
    ],
  },
  {
    key: "resources",
    label: "Resources",
    slot: "NAVBAR_RESOURCES",
    links: [
      { label: "Emergency & CPR", description: "Free first-response and CPR guidance.", href: "/emergency", icon: Siren },
      { label: "News & updates", description: "Product and healthcare technology updates.", href: "/news", icon: Newspaper },
      { label: "Podcasts", description: "Conversations with healthcare professionals.", href: "/podcasts", icon: Mic },
      { label: "Help centre", description: "Guides, tutorials and troubleshooting.", href: "/help", icon: LifeBuoy },
      { label: "Pricing", description: "Plans for doctors and facilities.", href: "/pricing", icon: CreditCard },
      { label: "Contact us", description: "Reach the right team.", href: "/contact", icon: Mail },
    ],
  },
  {
    key: "about",
    label: "About",
    slot: "NAVBAR_ABOUT",
    links: [
      { label: "About Medic1905", description: "What the platform is and who it serves.", href: "/about", icon: Info },
      { label: "Our mission", description: "The principles behind the product.", href: "/mission", icon: Compass },
      { label: "Our team", description: "Meet the people behind Medic1905.", href: "/team", icon: Users },
      { label: "Contact us", description: "General, partnership and support enquiries.", href: "/contact", icon: Mail },
    ],
  },
];

/**
 * Public site header: logo left, mega menus in the centre, theme toggle and
 * account actions on the right. Each menu combines ordinary navigation with a
 * single promotional card drawn from the CMS (or the platform's own message),
 * so the header reads as a menu first and a promotion second.
 */
export function SiteHeader() {
  const { theme, toggleTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileSection, setMobileSection] = useState<string | null>(null);
  const [promotions, setPromotions] = useState<Record<string, Promotion>>({});
  const closeTimer = useRef<number | undefined>(undefined);
  const navRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const mobileId = useId();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Promotions load after first paint so the menu is usable immediately; the
  // built-in first-party message is shown until then.
  useEffect(() => {
    let cancelled = false;
    for (const menu of MENUS) {
      fetch(`/api/public/promotions?slot=${menu.slot}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { promotion?: Promotion } | null) => {
          if (cancelled || !data?.promotion) return;
          setPromotions((current) => ({ ...current, [menu.slot]: data.promotion as Promotion }));
        })
        .catch(() => undefined);
    }
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !navRef.current?.contains(event.target)) setOpenMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const key = openMenu;
        setOpenMenu(null);
        triggerRefs.current[key]?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const hoverOpen = (key: string) => {
    window.clearTimeout(closeTimer.current);
    setOpenMenu(key);
    const promo = promotions[MENUS.find((m) => m.key === key)?.slot ?? ""] ?? null;
    if (promo) trackPromotion(promo, "IMPRESSION");
  };
  const hoverClose = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpenMenu(null), 140);
  };

  const linkClass = `rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground ${focusRing}`;

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,box-shadow,border-color] duration-300 motion-reduce:transition-none ${
        scrolled
          ? "border-border bg-background/95 shadow-[0_1px_12px_rgba(0,0,0,0.06)] backdrop-blur-xl"
          : "border-transparent bg-background/70 backdrop-blur-md"
      }`}
    >
      <div
        className={`mx-auto grid w-full max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-3 px-4 transition-[height] duration-300 motion-reduce:transition-none lg:px-8 ${
          scrolled ? "h-16" : "h-20"
        }`}
      >
        <Link
          href="/"
          aria-label="Medic1905 home"
          className={`flex shrink-0 items-center rounded-xl transition-opacity hover:opacity-80 ${focusRing}`}
        >
          <BrandMark className={`transition-[height] duration-300 motion-reduce:transition-none ${scrolled ? "h-8" : "h-9"}`} />
        </Link>

        <div ref={navRef} className="hidden items-center justify-start gap-0.5 pl-4 lg:flex">
          <nav aria-label="Primary" className="flex items-center gap-0.5">
            {MENUS.map((menu) => {
              const isOpen = openMenu === menu.key;
              const promo = promotions[menu.slot] ?? defaultPromotion(menu.slot);
              return (
                <div
                  key={menu.key}
                  className="relative"
                  onMouseEnter={() => hoverOpen(menu.key)}
                  onMouseLeave={hoverClose}
                >
                  <button
                    ref={(node) => { triggerRefs.current[menu.key] = node; }}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`menu-${menu.key}`}
                    aria-haspopup="true"
                    onClick={() => setOpenMenu(isOpen ? null : menu.key)}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowDown") {
                        event.preventDefault();
                        hoverOpen(menu.key);
                      }
                    }}
                    className={`inline-flex items-center gap-1 ${linkClass} ${isOpen ? "text-foreground" : ""}`}
                  >
                    {menu.label}
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>

                  {isOpen && (
                    <div id={`menu-${menu.key}`} className="absolute left-0 top-full z-50 pt-3">
                      <div className="w-[min(48rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl">
                        <div className="grid gap-4 p-3 sm:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                          <ul className={`grid gap-1 ${menu.links.length > 4 ? "sm:grid-cols-2" : ""}`}>
                            {menu.links.map((item) => {
                              const Icon = item.icon;
                              return (
                                <li key={item.href + item.label}>
                                  <Link
                                    href={item.href}
                                    onClick={() => setOpenMenu(null)}
                                    className={`flex items-start gap-2.5 rounded-xl p-2.5 transition-colors hover:bg-accent ${focusRing}`}
                                  >
                                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background" aria-hidden="true">
                                      <Icon className="h-4 w-4" />
                                    </span>
                                    <span className="min-w-0">
                                      <span className="block text-sm font-semibold">{item.label}</span>
                                      <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{item.description}</span>
                                    </span>
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                          <PromoCard promotion={promo} />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-4 py-2.5">
                          <p className="text-[11px] text-muted-foreground">Care tools for patients, professionals and facilities.</p>
                          <Link href="/contact" onClick={() => setOpenMenu(null)} className="text-[11px] font-semibold hover:underline">
                            Talk to our team
                          </Link>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            <Link href="/contact" className={linkClass}>Contact Us</Link>
          </nav>
        </div>

        <div className="col-start-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            data-testid="button-home-theme-toggle"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground ${focusRing}`}
          >
            {theme === "dark" ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
          </button>
          <Link
            href="/auth/login"
            data-testid="link-home-login"
            className={`hidden h-10 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-accent sm:inline-flex ${focusRing}`}
          >
            Log in
          </Link>
          <Link
            href="/auth/signup"
            data-testid="link-home-signup"
            className={`inline-flex h-10 items-center whitespace-nowrap rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-opacity hover:opacity-85 ${focusRing}`}
          >
            Get started
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            aria-controls={mobileId}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            data-testid="button-home-mobile-menu"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden ${focusRing}`}
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav id={mobileId} aria-label="Mobile" className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-background px-4 pb-5 pt-2 lg:hidden">
          {MENUS.map((menu) => {
            const expanded = mobileSection === menu.key;
            const promo = promotions[menu.slot] ?? defaultPromotion(menu.slot);
            return (
              <div key={menu.key} className="border-b border-border/60 last:border-0">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => {
                    setMobileSection(expanded ? null : menu.key);
                    if (!expanded) trackPromotion(promo, "IMPRESSION");
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-3.5 text-base font-semibold ${focusRing}`}
                >
                  {menu.label}
                  <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                {expanded && (
                  <div className="mb-3 space-y-3 pl-2">
                    <ul className="grid gap-0.5">
                      {menu.links.map((item) => (
                        <li key={item.href + item.label}>
                          <Link
                            href={item.href}
                            onClick={() => { setMobileOpen(false); setMobileSection(null); }}
                            className={`block rounded-lg px-2 py-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground ${focusRing}`}
                          >
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <PromoCard promotion={promo} variant="compact" />
                  </div>
                )}
              </div>
            );
          })}
          <Link href="/contact" onClick={() => setMobileOpen(false)} className={`block rounded-lg px-2 py-3.5 text-base font-semibold ${focusRing}`}>Contact Us</Link>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-4">
            <Link href="/auth/login" onClick={() => setMobileOpen(false)} className={`rounded-full border border-border px-4 py-3 text-center text-sm font-semibold ${focusRing}`}>Log in</Link>
            <Link href="/auth/signup" onClick={() => setMobileOpen(false)} className={`rounded-full bg-foreground px-4 py-3 text-center text-sm font-semibold text-background ${focusRing}`}>Get started</Link>
          </div>
        </nav>
      )}
    </header>
  );
}
