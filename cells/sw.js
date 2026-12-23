/* Age of Cells service worker. Network first: an online visit always gets the newest build (no-store), and the last
   good copy is kept so the game still opens offline. Scope is the folder it is served from. */
const CACHE = 'age-of-cells-v4-2a63c8a1e279';
const SHELL = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-192.png', './icons/icon-maskable-512.png'];
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })))).catch(() => {}));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if ((key.startsWith('age-of-cells-v3-') || key.startsWith('age-of-cells-v4-')) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const page = request.mode === 'navigate', key = new URL(url); if (page) key.search = '';
  event.respondWith((async () => {
    try {
      const fresh = await fetch(page ? new Request(url.href, { cache: 'no-store', credentials: 'same-origin' }) : new Request(request, { cache: 'no-store' }));
      if (fresh.ok) { const copy = fresh.clone(); caches.open(CACHE).then(cache => cache.put(key.href, copy)).catch(() => {}); }
      return fresh;
    } catch (offline) {
      const cache = await caches.open(CACHE);
      return (await cache.match(key.href)) || (page && ((await cache.match(new URL('./', self.location).href)) || (await cache.match(new URL('./index.html', self.location).href)))) || Response.error();
    }
  })());
});
