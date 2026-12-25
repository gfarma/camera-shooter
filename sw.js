// Κρατά μόνο τα βαριά αρχεία (αναγνώριση, 27 MB), ώστε να μην κατεβαίνουν ξανά. Για όλα τα άλλα ρωτά πάντα τον server αν άλλαξαν, για να μη μείνει ποτέ κινητό με παλιά έκδοση.
const CACHE = 'heavy-3'; // άλλαξε αριθμό όταν αλλάξει αρχείο στα vendor/ ή models/

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (!/\/(vendor|models)\//.test(url.pathname)) { e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => fetch(e.request))); return; }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), hit = await cache.match(url.pathname);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.status === 200) e.waitUntil(cache.put(url.pathname, res.clone()).catch(() => {})); // γεμάτη μνήμη: απλά δεν κρατιέται
    return res;
  })());
});
