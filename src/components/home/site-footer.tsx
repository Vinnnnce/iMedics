"use client";

import { useState } from "react";
import { PublicEntryLink as Link } from "@/components/shared/public-entry-link";
import { ChevronDown, Mail, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/home/site-header";
import { DownloadAppSection } from "@/components/pwa/download-app-section";
import { IMEDICS_CONTACT, IMEDICS_SITE_FOOTER } from "@/lib/home/imedics-home-content";

/**
 * Official social accounts are supplied through environment variables so no
 * URL is ever invented. Only accounts that are configured are rendered.
 */
const SOCIAL_LINKS = [
  { label: "LinkedIn", href: process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN },
  { label: "X", href: process.env.NEXT_PUBLIC_SOCIAL_X },
  { label: "Facebook", href: process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK },
  { label: "Instagram", href: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM },
  { label: "YouTube", href: process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE },
].filter((item): item is { label: string; href: string } => /^https:\/\//.test(item.href ?? ""));

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Multi-column footer; columns collapse into accordions below the md breakpoint. */
export function SiteFooter() {
  const [open, setOpen] = useState<Record<string, boolean>>({});

  return (
    <footer className="border-t border-border bg-card" data-testid="site-footer">
      <div className="mx-auto w-full max-w-7xl px-4 py-12 lg:px-8 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <div>
            <Link href="/" aria-label="Medic1905 home" className={`inline-flex rounded-xl ${focusRing}`}>
              <BrandMark className="h-9" />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              A healthcare platform, not a medical provider. Doctors and facilities are responsible
              for clinical decisions; AI content is informational only.
            </p>
            <a href={`mailto:${IMEDICS_CONTACT.email}`} className={`mt-4 inline-flex items-center gap-2 text-sm font-medium hover:underline ${focusRing}`}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              {IMEDICS_CONTACT.email}
            </a>
            {SOCIAL_LINKS.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Social media">
                {SOCIAL_LINKS.map((item) => (
                  <li key={item.label}>
                    <a href={item.href} target="_blank" rel="noopener noreferrer" className={`rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent ${focusRing}`}>
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-0 md:grid-cols-3 md:gap-x-8 md:gap-y-10 xl:grid-cols-5">
            {IMEDICS_SITE_FOOTER.map((group) => {
              const expanded = Boolean(open[group.key]);
              const listId = `footer-${group.key}`;
              return (
                <nav key={group.key} aria-label={group.heading} className="border-b border-border md:border-0">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={listId}
                      onClick={() => setOpen((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                      className={`flex w-full items-center justify-between py-4 text-left uppercase tracking-wider md:pointer-events-none md:cursor-default md:py-0 ${focusRing}`}
                    >
                      {group.heading}
                      <ChevronDown className={`h-4 w-4 transition-transform md:hidden ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                    </button>
                  </h3>
                  <ul id={listId} className={`${expanded ? "block" : "hidden"} space-y-2.5 pb-4 md:mt-4 md:block md:pb-0`}>
                    {group.links.map((link) => (
                      <li key={link.label}>
                        <Link href={link.href} className={`text-sm text-muted-foreground transition-colors hover:text-foreground ${focusRing}`}>
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              );
            })}
          </div>
        </div>

        <DownloadAppSection />

        <div className="mt-12 flex flex-col gap-3 border-t border-border pt-6 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} Medic1905. All rights reserved.</p>
          <p className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Secure records · role-based access · full audit trail
          </p>
        </div>
      </div>
    </footer>
  );
}
