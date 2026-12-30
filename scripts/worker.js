// Each installation owns only its scope and the reviewed static files.
// Query strings select workstations without changing the HTML shell.
const root = self.registration.scope;
const prefix = 'clinicsync-' + root + '-';
const current = prefix + CACHE;
const paths = new Set(ASSETS.map((path) => new URL(path, root).href));
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(current)
      .then((cache) => cache.addAll([...paths]))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== current) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== 'GET') return;
  url.search = '';
  if (!paths.has(url.href)) return;
  event.respondWith(
    caches.open(current).then(async (cache) => (await cache.match(url.href)) || fetch(request)),
  );
});
