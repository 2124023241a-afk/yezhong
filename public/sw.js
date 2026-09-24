const CACHE = "ft-__SW_VERSION__";
const PRECACHE = ["/", "/index.html", "/manifest.json", "/icons/icon-512.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      // An update replaces an older cache name; a fresh install has none.
      const isUpdate = keys.some((k) => k !== CACHE);
      return Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
        .then(() => self.clients.claim())
        .then(async () => {
          if (!isUpdate) return;
          // Only on updates: force every open tab to reload so it picks up the
          // new index.html and chunk hashes. This heals tabs opened against an
          // older build that would otherwise fail to lazy-load deleted chunks.
          const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
          for (const client of clients) {
            try {
              await client.navigate(client.url);
            } catch {}
          }
        });
    })
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Navigation: network-first so builds always serve the latest index.html
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => cached || caches.match("/index.html"))
        )
    );
    return;
  }

  // Hashed static assets: cache-first so they work offline
  e.respondWith(
    caches.match(req).then((cached) => {
      const fetched = fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetched;
    })
  );
});
