// GasBlend service worker. It only exists so Android (and desktop Chrome/Edge)
// can install GasBlend as an app and open it quickly. It never caches Supabase
// or any other outside request, so fills, customers and history are always live.
const CACHE = "gasblend-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase etc. go straight to the network

  // Pages: always try the network first so a new deploy shows up right away,
  // and fall back to the last copy if the shop's Wi-Fi drops.
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(CACHE)).put("./", res.clone());
        return res;
      } catch {
        return (await caches.match("./")) || Response.error();
      }
    })());
    return;
  }

  // Built files have a hash in their name, so a cached copy never goes stale.
  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    const res = await fetch(req);
    if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
    return res;
  })());
});
