// 大檔（three.js、MediaPipe、模型、字型）先用快取；其他檔案先抓網路上的新版，離線時才用快取。
const CACHE = 'bike-live-v2';
const HEAVY = /\/(vendor|fonts|icons)\//;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('bike-live-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit && HEAVY.test(url.pathname)) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    } catch (err) { if (hit) return hit; throw err; }
  })());
});
