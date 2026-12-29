/**
 * JugaadLab Studio Service Worker v2.7 — Resilient Offline App Shell
 * - Individual asset caching (one 404 never kills the entire offline cache!)
 * - Network-first for HTML, JS & CSS so updates never mix old & new ES modules!
 * - Never caches /api/* requests.
 */

const CACHE_NAME = "jugaadlab-studio-v6.1";
const APP_SHELL = [
  "/",
  "/index.html",
  "/styles.css",
  "/manifest.json",
  "/privacy.html",
  "/terms.html",
  "/assets/icon.svg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/js/app.js",
  "/js/data/parts.js",
  "/js/data/blueprints.js",
  "/js/data/templates.js",
  "/js/engine/ai-client.js",
  "/js/engine/auth-sync.js",
  "/js/engine/circuit-render.js",
  "/js/engine/diagram.js",
  "/js/engine/exporter.js",
  "/js/engine/markdown.js",
  "/js/engine/matcher.js",
  "/js/engine/simulator.js",
  "/js/engine/sim-stage.js",
  "/js/engine/pdf-gen.js",
  "/js/engine/tools.js",
  "/js/engine/validator.js",
  "/js/engine/virtual-runner.js",
  "/js/engine/wokwi-circuit.js",
  "/js/ui/tools-modal.js",
  "/js/ui/community-modal.js",
  "/js/ui/icons.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(APP_SHELL.map((url) => cache.add(url)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Network-first for HTML, JS & CSS (prevents mixed old/new module versions after deploy!)
  if (
    req.mode === "navigate" ||
    url.pathname === "/" ||
    /\.(html|js|mjs|css)$/i.test(url.pathname)
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || (req.mode === "navigate" ? caches.match("/index.html") : undefined)))
    );
    return;
  }

  // Cache-first for immutable icons/images
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
