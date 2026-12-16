// Only immutable public game assets belong in this cache. No room views or account data.
const key = 'hollow-ASSET_VERSION';
const files = ASSET_LIST;
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      await cache.addAll(files);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('hollow-') && k !== key) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const request = new URL(event.request.url);
  if (request.origin !== self.location.origin) return;
  const root = new URL('./', self.location.href);
  if (request.pathname === root.pathname) request.pathname += 'index.html';
  const file = request.pathname.slice(root.pathname.length);
  if (!request.pathname.startsWith(root.pathname) || !files.includes(file)) return;
  event.respondWith(
    caches
      .open(key)
      .then((cache) => cache.match(file))
      .then((hit) => hit || fetch(event.request)),
  );
});
