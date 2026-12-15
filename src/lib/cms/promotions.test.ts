import { describe, expect, it } from "vitest";
import { defaultPromotion, safeHref, type PromoSlot } from "./promotions";
import { pageDefinition } from "./registry";

const SLOTS: PromoSlot[] = [
  "NAVBAR_SERVICES", "NAVBAR_PLATFORM", "NAVBAR_RESOURCES", "NAVBAR_ABOUT",
  "LOGIN", "SIGNUP", "SIDEBAR_PATIENT", "SIDEBAR_DOCTOR", "SIDEBAR_FACILITY", "FOOTER",
];

describe("promotion defaults", () => {
  it("fills every slot with first-party, non-empty copy", () => {
    for (const slot of SLOTS) {
      const promo = defaultPromotion(slot);
      expect(promo.slot).toBe(slot);
      expect(promo.house).toBe(true);
      expect(promo.id).toBeNull();
      expect(promo.title.length).toBeGreaterThan(10);
      expect(promo.content.length).toBeGreaterThan(10);
    }
  });

  it("uses only internal or https destinations", () => {
    for (const slot of SLOTS) {
      const href = defaultPromotion(slot).href;
      expect(href.startsWith("/") || href.startsWith("https://"), `${slot}: ${href}`).toBe(true);
    }
  });

  it("rejects unsafe links but keeps local and https ones", () => {
    expect(safeHref("/mission", "/")).toBe("/mission");
    expect(safeHref("//evil.example", "/")).toBe("/");
    expect(safeHref("javascript:alert(1)", "/")).toBe("/");
    expect(safeHref("http://insecure.example", "/")).toBe("/");
    expect(safeHref("https://medic1905.com/news", "/")).toBe("https://medic1905.com/news");
  });
});

describe("CMS registry", () => {
  it("declares the public pages wired by this change", () => {
    for (const key of ["home", "about", "mission"]) {
      const page = pageDefinition(key);
      expect(page, key).toBeTruthy();
      expect(page?.sections.some((section) => section.wired)).toBe(true);
    }
  });

  it("keeps defaults inside managed sections", () => {
    const mission = pageDefinition("mission");
    expect(mission?.sections.map((section) => section.key)).toEqual(["hero", "values"]);
    expect(mission?.sections[1].defaultContent.card1Title?.length).toBeGreaterThan(5);
  });
});
