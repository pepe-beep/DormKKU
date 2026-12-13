// DormKKU Service Worker (Phase 8) — Offline-first PWA
// กลยุทธ์: app shell = stale-while-revalidate (cache-first + อัปเดตเบื้องหลัง)
//          /api GET = network-first (สดเมื่อออนไลน์) + cache fallback (ออฟไลน์ยังเห็นผลล่าสุด)
//          POST/DELETE/PATCH ทุกชนิด = ไม่ cache (ผ่านตรง ๆ — auth/PDPA ปลอดภัย)
const VERSION = "dormkku-v1";
const SHELL_CACHE = `${VERSION}-shell`;
const API_CACHE = `${VERSION}-api`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(["/", "/index.html", "/manifest.webmanifest"]))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // ข้าม request ข้าม origin

  if (req.method !== "GET") return; // mutation ผ่านตรง ๆ

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(req, API_CACHE));
    return;
  }
  event.respondWith(staleWhileRevalidate(req, SHELL_CACHE));
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const fresh = await fetch(req);
    if (fresh.ok) cache.put(req, fresh.clone());
    return fresh;
  } catch {
    const cached = await cache.match(req);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: "OFFLINE", message: "ออฟไลน์ — แสดงผลล่าสุดที่เคยเปิด" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
  const refresh = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) {
    void refresh; // อัปเดต cache เบื้องหลัง ไม่รอ (ความผิดพลาดปล่อยผ่าน)
    return cached;
  }
  const fresh = await refresh;
  if (fresh && fresh.ok) return fresh;
  if (req.mode === "navigate") {
    const shell = await cache.match("/index.html");
    if (shell) return shell;
  }
  return new Response("ออฟไลน์", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
