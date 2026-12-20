import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

const root = process.cwd();
const serviceWorker = readFileSync(join(root, "public/sw.js"), "utf8");
const offlineShell = readFileSync(join(root, "public/offline.html"), "utf8");

describe("web app manifest", () => {
  const app = manifest();

  it("is installable with the required identity and display mode", () => {
    expect(app.name).toBe("Medic1905");
    expect(app.short_name).toBe("Medic1905");
    expect(app.start_url).toBe("/");
    expect(app.scope).toBe("/");
    expect(app.display).toBe("standalone");
    expect(app.theme_color).toBe("#1352A3");
    expect(app.background_color).toBe("#FFFFFF");
  });

  it("provides every required icon size plus maskable icons", () => {
    const sizes = (app.icons ?? []).map((icon) => icon.sizes);
    for (const size of ["72x72", "96x96", "128x128", "144x144", "152x152", "192x192", "256x256", "384x384", "512x512"]) {
      expect(sizes).toContain(size);
    }
    const maskable = (app.icons ?? []).filter((icon) => icon.purpose === "maskable");
    expect(maskable.map((icon) => icon.sizes)).toEqual(["192x192", "512x512"]);
  });
});

describe("service worker", () => {
  it("never caches API, authentication or clinical endpoints", () => {
    expect(serviceWorker).toContain('url.pathname.startsWith("/api/")');
    expect(serviceWorker).toContain('url.pathname.startsWith("/auth/")');
    expect(serviceWorker).toContain('request.headers.has("authorization")');
    // HTML is network-only, so signed-in pages cannot be replayed from cache.
    expect(serviceWorker).not.toMatch(/cache\.put\(request,\s*response\.clone\(\)\);\s*\/\/\s*HTML/);
  });

  it("precaches the offline shell and supports a user-approved update", () => {
    expect(serviceWorker).toContain('const PRECACHE = ["/offline.html"');
    expect(serviceWorker).toContain("SKIP_WAITING");
    expect(serviceWorker).toContain("self.skipWaiting()");
    expect(serviceWorker).toContain("clients.claim()");
    expect(serviceWorker).toContain("caches.delete(key)");
  });

  it("keeps push notifications generic and opens the relevant page", () => {
    expect(serviceWorker).toContain('self.addEventListener("push"');
    expect(serviceWorker).toContain("You have a new notification.");
    expect(serviceWorker).toContain("notificationclick");
  });

  it("serves the offline shell for failed navigations", () => {
    expect(serviceWorker).toContain('cache.match("/offline.html")');
  });
});

describe("offline shell", () => {
  it("explains that clinical data needs a connection and nothing was queued", () => {
    expect(offlineShell).toContain("You are offline");
    expect(offlineShell).toContain("never stored on this device");
    expect(offlineShell).toContain("Nothing you did offline has been queued");
    expect(offlineShell).not.toContain("<script");
  });
});
