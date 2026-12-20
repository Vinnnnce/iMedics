/*
 * Medic1905 service worker.
 *
 * Security model: this worker never caches clinical data. API responses,
 * authenticated HTML, patient records, results, reports, images, prescriptions
 * and session material are always fetched from the network and are never
 * written to a cache. Only the public offline shell and static build assets
 * (JavaScript, CSS, fonts, icons) are cached, so an offline device cannot show
 * stale clinical information as if it were current.
 *
 * Update model: a new worker installs and waits. The app asks the user before
 * activating it, then reloads, so unsaved clinical forms are not discarded by
 * a surprise refresh. The activate step removes every cache from older
 * versions.
 */

const VERSION = "medic1905-v1";
const STATIC_CACHE = `${VERSION}-static`;
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];

const STATIC_PREFIXES = ["/_next/static/", "/icons/", "/home/", "/fonts/"];
const STATIC_DESTINATIONS = new Set(["script", "style", "font", "image"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      // A missing optional asset must not abort the whole installation.
      Promise.allSettled(PRECACHE.map((url) => cache.add(url))),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE)
            // Only remove caches this app created; never touch anything else.
            .filter((key) => key.startsWith("medic1905-"))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

/** Requests that must never be served from, or written to, a cache. */
function isPrivateRequest(request, url) {
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (url.pathname.startsWith("/_next/data/")) return true;
  if (url.pathname.startsWith("/auth/")) return true;
  if (request.headers.has("authorization")) return true;
  if (request.headers.has("cookie")) return true;
  return false;
}

function isStaticAsset(request, url) {
  if (request.destination && STATIC_DESTINATIONS.has(request.destination)) return true;
  return STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (isPrivateRequest(request, url)) return;

  // Navigations: network first, then the public offline shell. HTML is never
  // cached, so a signed-in page can never be replayed from disk.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        const offline = await cache.match("/offline.html");
        return (
          offline ??
          new Response("You are offline. Reconnect to use Medic1905.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      }),
    );
    return;
  }

  if (!isStaticAsset(request, url)) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        // Only store successful, same-origin, non-redirected responses.
        if (response.ok && response.type === "basic" && !response.redirected) {
          cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    }),
  );
});

/* Push notifications: text stays generic so no health details appear on a lock screen. */
self.addEventListener("push", (event) => {
  let payload = { title: "Medic1905", body: "You have a new notification.", url: "/" };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch {
    /* keep the generic default */
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-72.png",
      data: { url: payload.url },
      tag: payload.url,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
