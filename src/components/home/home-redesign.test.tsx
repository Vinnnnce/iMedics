import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import {
  IMEDICS_ECOSYSTEM_NODES, IMEDICS_PLATFORM_MODULES, IMEDICS_SERVICE_MENU, IMEDICS_SITE_FOOTER,
  IMEDICS_TRUST_PILLARS,
} from "@/lib/home/imedics-home-content";

vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: "light", toggleTheme: () => undefined }) }));

import { SiteHeader } from "@/components/home/site-header";
import { SiteFooter } from "@/components/home/site-footer";
import { EcosystemSection, FinalCta, Hero, PlatformShowcase, TrustSection } from "@/components/home/home-sections";

/** A destination is valid when its page exists; hash links must target the homepage. */
function destinationExists(href: string): boolean {
  const [pathname] = href.split("#");
  if (!pathname || pathname === "/") return true;
  return existsSync(path.join(process.cwd(), "src/app", pathname, "page.tsx"));
}

describe("redesigned homepage content", () => {
  it("links every services menu and footer item to an existing destination", () => {
    for (const item of IMEDICS_SERVICE_MENU) expect(destinationExists(item.href), item.href).toBe(true);
    for (const group of IMEDICS_SITE_FOOTER) {
      for (const link of group.links) expect(destinationExists(link.href), link.href).toBe(true);
    }
  });

  it("covers every audience, ecosystem entity and platform module requested", () => {
    expect(IMEDICS_SERVICE_MENU.map((i) => i.label)).toEqual([
      "For Patients", "For Doctors", "For Hospitals", "For Laboratories", "For Diagnostic Centres", "For Pharmacies",
    ]);
    expect(IMEDICS_ECOSYSTEM_NODES).toHaveLength(8);
    expect(IMEDICS_PLATFORM_MODULES).toHaveLength(6);
    expect(IMEDICS_TRUST_PILLARS).toHaveLength(6);
  });

  it("points homepage anchors at ids that the homepage renders", () => {
    const html = renderToString(<><EcosystemSection /><PlatformShowcase /><TrustSection /></>);
    for (const id of ["ecosystem", "platform", "trust"]) expect(html).toContain(`id="${id}"`);
  });
});

describe("redesigned homepage rendering", () => {
  it("renders the header with the requested navigation", () => {
    const html = renderToString(<SiteHeader />);
    for (const text of ["Services", "About", "Contact Us", "Log in", "Get started"]) expect(html).toContain(text);
    expect(html).toContain('aria-expanded="false"');
  });

  it("renders the hero, final CTA and a footer with every column", () => {
    const hero = renderToString(<Hero />);
    expect(hero).toContain("Connected Healthcare. Smarter Decisions. Better Outcomes.");
    expect(hero).toContain("Get Started");
    expect(hero).toContain("Explore Medic1905");
    const cta = renderToString(<FinalCta />);
    expect(cta).toContain("Create account");
    const footer = renderToString(<SiteFooter />);
    for (const group of IMEDICS_SITE_FOOTER) expect(footer).toContain(group.heading);
    expect(footer.match(/©/g)?.length).toBe(1);
  });

  it("never invents social links when none are configured", () => {
    expect(renderToString(<SiteFooter />)).not.toContain('aria-label="Social media"');
  });
});
