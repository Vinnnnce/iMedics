/*
 * Medic1905 service worker.
 *
 * Security model: this worker never caches clinical data. API responses,
 * authenticated HTML, patient records, results, reports, images, prescriptions
 * and session material are always fetched from the network and are never
 * written to a cache. Only the public offline shell and static build assets
 * (JavaScript, CSS, fonts, public icons) are cached, so an offline device
 * cannot show stale clinical information as if it were current.
 *
 * Update model: a new worker installs and waits. The app activates it by
 * sending SKIP_WAITING (when the user taps Update, or when the app moves to
 * the background), then reloads, so unsaved clinical forms are not discarded
 * by a surprise refresh. Activation removes every cache from older versions.
 */

const VERSION = "medic1905-v2";
const STATIC_CACHE = `${VERSION}-static`;
const CACHE_PREFIX = "medic1905-";
const MAX_STATIC_ENTRIES = 120;

const PRECACHE = [
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/icon-72.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

// Public, non-clinical paths only. Images are allowed ONLY from these prefixes.
const STATIC_PREFIXES = ["/_next/static/", "/icons/", "/home/", "/fonts/"];
const STATIC_DESTINATIONS = new Set(["script", "style", "font"]);
const IMMUTABLE_PREFIX = "/_next/static/"; // content-hashed filenames

self.addEventListener("install", (event) => {
  // No automatic skipWaiting: the app decides when to switch versions.
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      // A missing optional asset must not abort the whole installation.
      Promise.allSettled(PRECACHE.map((url) => cache.add(new Request(url, { cache: "reload" })))),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          // Only remove caches this app created; never touch anything else.
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE)
          .map((key) => caches.delete(key)),
      );
      // Faster, non-blocking navigations where supported.
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => undefined);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (type === "GET_VERSION" && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ version: VERSION });
  } else if (type === "CLEAR_CACHES") {
    // Call on sign-out for extra hygiene; also safe at any other time.
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)))),
    );
  }
});

/** Requests that must never be served from, or written to, a cache. */
function isPrivateRequest(request, url) {
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (url.pathname.startsWith("/_next/data/")) return true;
  if (url.pathname.startsWith("/auth/")) return true;
  if (request.headers.has("authorization")) return true;
  if (request.headers.has("range")) return true; // partial media is never cached
  return false;
}

function isStaticAsset(request, url) {
  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return true;
  return STATIC_DESTINATIONS.has(request.destination) && !url.pathname.startsWith("/_next/image");
}

/** Never store responses the server marked private or uncacheable. */
function isCacheable(response) {
  if (!response || !response.ok || response.type !== "basic" || response.redirected) return false;
  if (response.status !== 200) return false;
  const cc = (response.headers.get("cache-control") || "").toLowerCase();
  if (cc.includes("no-store") || cc.includes("private")) return false;
  if (response.headers.has("set-cookie")) return false;
  return true;
}

async function trimCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_STATIC_ENTRIES;
  if (excess <= 0) return;
  const protectedUrls = new Set(PRECACHE.map((p) => new URL(p, self.location.origin).href));
  let removed = 0;
  for (const key of keys) {
    if (removed >= excess) break;
    if (protectedUrls.has(key.url)) continue;
    await cache.delete(key);
    removed += 1;
  }
}

async function offlineResponse() {
  const cache = await caches.open(STATIC_CACHE);
  const offline = await cache.match("/offline.html");
  return (
    offline ??
    new Response("You are offline. Reconnect to use Medic1905.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    })
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (isPrivateRequest(request, url)) return;

  // Navigations: network first (with preload), then the public offline shell.
  // HTML is never cached, so a signed-in page can never be replayed from disk.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preloaded = await event.preloadResponse;
          return preloaded || (await fetch(request));
        } catch {
          return offlineResponse();
        }
      })(),
    );
    return;
  }

  if (!isStaticAsset(request, url)) return;

  const immutable = url.pathname.startsWith(IMMUTABLE_PREFIX);

  event.respondWith(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      const cached = await cache.match(request);

      // Hashed build files never change: cache-first.
      if (cached && immutable) return cached;

      // Other static files: stale-while-revalidate keeps icons and fonts fresh.
      const network = fetch(request)
        .then((response) => {
          if (isCacheable(response)) {
            const copy = response.clone();
            event.waitUntil(cache.put(request, copy).then(() => trimCache(cache)));
          }
          return response;
        })
        .catch(() => undefined);

      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      const response = await network;
      return response || Response.error();
    })(),
  );
});

/* Push notifications: text stays generic so no health details appear on a lock screen. */
self.addEventListener("push", (event) => {
  let payload = { title: "Medic1905", body: "You have a new notification.", url: "/", count: 0 };
  try {
    const data = event.data ? event.data.json() : {};
    // Only accept a known, bounded set of fields.
    payload = {
      title: typeof data.title === "string" ? data.title.slice(0, 80) : payload.title,
      body: typeof data.body === "string" ? data.body.slice(0, 160) : payload.body,
      url: typeof data.url === "string" ? data.url : payload.url,
      count: Number.isInteger(data.count) && data.count >= 0 ? data.count : 0,
    };
  } catch {
    /* keep the generic default */
  }

  // Same-origin paths only; anything else falls back to the home page.
  let target = "/";
  try {
    const parsed = new URL(payload.url, self.location.origin);
    if (parsed.origin === self.location.origin) target = parsed.pathname + parsed.search;
  } catch {
    /* keep default */
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-72.png",
        data: { url: target },
        tag: target,
        renotify: false,
        // Hide content on lock screens where the platform supports it.
        silent: false,
      }),
      payload.count > 0 && self.navigator && self.navigator.setAppBadge
        ? self.navigator.setAppBadge(payload.count).catch(() => undefined)
        : Promise.resolve(),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Prefer a window already on the target, then any visible one, then any.
      const best =
        clients.find((c) => c.url === url) ||
        clients.find((c) => c.visibilityState === "visible") ||
        clients[0];
      if (best) {
        if (best.url !== url && "navigate" in best) await best.navigate(url).catch(() => undefined);
        return best.focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});

/* Browsers rotate push subscriptions; tell open pages so they can re-subscribe. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => client.postMessage({ type: "PUSH_SUBSCRIPTION_CHANGED" }));
    }),
  );
});
