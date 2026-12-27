// Made by Farbod Yekta.
// App shell is served from cache and refreshed in the background, so the app opens offline.
const PREFIX = "sql-join-studio-";
const VERSION = PREFIX + "v3-pro-links";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "core.js",
  "license-core.js",
  "pro-gate.js",
  "app.js",
  "data/datasets.json",
  "vendor/sql-wasm.js",
  "vendor/sql-wasm.wasm",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/api/")) return;
  event.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    if (hit) { event.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh.catch(async () => (req.mode === "navigate" ? cache.match("index.html") : Response.error()));
  }));
});
