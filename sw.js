/**
 * JugaadLab Studio Service Worker — Offline-ready App Shell
 * - Never caches /api/* or non-GET requests (live AI, auth, sync stay fresh).
 * - Network-first for HTML pages so updates appear automatically.
 * - Stale-while-revalidate for JS, CSS, icons, and manifest.
 */

const CACHE_NAME = "jugaadlab-studio-v2.5";
const APP_SHELL = [
  "/",
  "/index.html",
  "/styles.css",
  "/manifest.json",
  "/assets/icon.svg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/js/app.js",
  "/js/data/parts.js",
  "/js/data/blueprints.js",
  "/js/engine/ai-client.js",
  "/js/engine/auth-sync.js",
  "/js/engine/diagram.js",
  "/js/engine/exporter.js",
  "/js/engine/markdown.js",
  "/js/engine/matcher.js",
  "/js/engine/simulator.js",
  "/js/engine/tools.js",
  "/js/engine/validator.js",
  "/js/ui/tools-modal.js",
  "/js/ui/community-modal.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Network-first for HTML navigations so users always get fresh updates
  if (req.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith(".html")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match("/index.html")))
    );
    return;
  }

  // Stale-while-revalidate for static assets
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
