"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { PublicEntryLink as Link } from "@/components/shared/public-entry-link";
import { ChevronDown, Menu, Moon, Sun, X } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { IMEDICS_ICONS } from "@/components/home/imedics-icons";
import { IMEDICS_SERVICE_MENU } from "@/lib/home/imedics-home-content";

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

/**
 * Public site header: logo left, Services mega menu / About / Contact Us in the
 * centre, theme toggle + Log in + Get started on the right. Becomes denser and
 * gains a shadow once the page scrolls. The Services menu is a disclosure
 * button (Enter/Space/Arrow Down opens, Arrow keys move, Escape closes and
 * returns focus) and also opens on hover for pointer users.
 */
export function SiteHeader() {
  const { theme, toggleTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [mobileServicesOpen, setMobileServicesOpen] = useState(false);
  const servicesRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const panelId = useId();
  const mobileId = useId();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!servicesOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !servicesRef.current?.contains(event.target)) setServicesOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setServicesOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [servicesOpen]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const moveFocus = useCallback((direction: 1 | -1 | "first" | "last") => {
    const items = Array.from(servicesRef.current?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? []);
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next = 0;
    if (direction === "last") next = items.length - 1;
    else if (typeof direction === "number") next = (current + direction + items.length) % items.length;
    items[next]?.focus();
  }, []);

  const onTriggerKey = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setServicesOpen(true);
      window.setTimeout(() => moveFocus("first"), 0);
    }
  };

  const onPanelKey = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowRight") { event.preventDefault(); moveFocus(1); }
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") { event.preventDefault(); moveFocus(-1); }
    else if (event.key === "Home") { event.preventDefault(); moveFocus("first"); }
    else if (event.key === "End") { event.preventDefault(); moveFocus("last"); }
  };

  const hoverOpen = () => { window.clearTimeout(closeTimer.current); setServicesOpen(true); };
  const hoverClose = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setServicesOpen(false), 150);
  };

  const linkClass = `rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground ${focusRing}`;

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,box-shadow,border-color] duration-300 motion-reduce:transition-none ${
        scrolled
          ? "border-border bg-background/90 shadow-[0_1px_12px_rgba(0,0,0,0.06)] backdrop-blur-xl"
          : "border-transparent bg-background/60 backdrop-blur-md"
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

        <nav className="hidden items-center justify-start gap-1 pl-6 lg:flex" aria-label="Primary">
          <div ref={servicesRef} className="relative" onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
            <button
              ref={triggerRef}
              type="button"
              aria-expanded={servicesOpen}
              aria-controls={panelId}
              aria-haspopup="true"
              onClick={() => setServicesOpen((open) => !open)}
              onKeyDown={onTriggerKey}
              data-testid="button-services-menu"
              className={`inline-flex items-center gap-1 ${linkClass}`}
            >
              Services
              <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${servicesOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {servicesOpen && (
              <div
                id={panelId}
                onKeyDown={onPanelKey}
                className="absolute left-0 top-full z-50 w-[34rem] pt-3"
              >
                <ul className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-popover p-3 shadow-xl">
                  {IMEDICS_SERVICE_MENU.map((item) => {
                    const Icon = IMEDICS_ICONS[item.icon];
                    return (
                      <li key={item.label}>
                        <Link
                          href={item.href}
                          data-menu-item
                          onClick={() => setServicesOpen(false)}
                          className={`flex items-start gap-3 rounded-xl p-3 transition-colors hover:bg-accent ${focusRing}`}
                        >
                          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background" aria-hidden="true">
                            <Icon className="h-4 w-4" />
                          </span>
                          <span>
                            <span className="block text-sm font-semibold">{item.label}</span>
                            <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{item.description}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
          <Link href="/about" className={linkClass}>About</Link>
          <Link href="/contact" className={linkClass}>Contact Us</Link>
        </nav>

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
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls={mobileId}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            data-testid="button-home-mobile-menu"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden ${focusRing}`}
          >
            {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav id={mobileId} aria-label="Mobile" className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-background px-4 pb-5 pt-2 lg:hidden">
          <button
            type="button"
            aria-expanded={mobileServicesOpen}
            onClick={() => setMobileServicesOpen((open) => !open)}
            className={`flex w-full items-center justify-between rounded-lg px-2 py-3.5 text-base font-semibold ${focusRing}`}
          >
            Services
            <ChevronDown className={`h-4 w-4 transition-transform ${mobileServicesOpen ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          {mobileServicesOpen && (
            <ul className="mb-2 ml-2 border-l border-border pl-3">
              {IMEDICS_SERVICE_MENU.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} onClick={() => setMenuOpen(false)} className={`block rounded-lg px-2 py-3 text-sm text-muted-foreground hover:text-foreground ${focusRing}`}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/about" onClick={() => setMenuOpen(false)} className={`block rounded-lg px-2 py-3.5 text-base font-semibold ${focusRing}`}>About</Link>
          <Link href="/contact" onClick={() => setMenuOpen(false)} className={`block rounded-lg px-2 py-3.5 text-base font-semibold ${focusRing}`}>Contact Us</Link>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-4">
            <Link href="/auth/login" onClick={() => setMenuOpen(false)} className={`rounded-full border border-border px-4 py-3 text-center text-sm font-semibold ${focusRing}`}>Log in</Link>
            <Link href="/auth/signup" onClick={() => setMenuOpen(false)} className={`rounded-full bg-foreground px-4 py-3 text-center text-sm font-semibold text-background ${focusRing}`}>Get started</Link>
          </div>
        </nav>
      )}
    </header>
  );
}
