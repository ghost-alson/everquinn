// Everquinn offline support.
// The app opens instantly from this device's copy and quietly refreshes it in the background,
// so a new version of index.html appears the second time you open the app.
// Only change CACHE if you add or rename files in FILES below.
const CACHE = 'everquinn-v1';
const COVERS = 'everquinn-covers-v1';
const COVER_MAX = 500;
// Cover images (1.3beta48, T17; 1.3beta49 adds Goodreads, Hardcover
// and Amazon, the other hosts this library's covers come from):
// cached on the device so repeat visits
// to the Library come from disk. Stale-while-revalidate, so a cover
// that changes upstream still shows up on the next visit; capped at
// COVER_MAX entries, oldest first. Google/Apple covers come back
// opaque (no CORS), so they cache on res.type === 'opaque'.
const isCoverReq = u => {
  const p = new URL(u);
  return p.hostname === 'covers.openlibrary.org'
    || p.hostname.endsWith('.mzstatic.com')
    || (p.hostname === 'books.google.com' && p.pathname.startsWith('/books/content'))
    || p.hostname.endsWith('.gr-assets.com')
    || p.hostname.endsWith('.hardcover.app')
    || p.hostname.endsWith('.media-amazon.com');
};
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== COVERS).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (isCoverReq(req.url)) {
    e.respondWith((async () => {
      const cache = await caches.open(COVERS);
      const hit = await cache.match(req, { ignoreSearch: true });
      const refresh = fetch(req).then(async res => {
        if (res && (res.ok || res.type === 'opaque')) {
          await cache.put(req, res.clone());
          const keys = await cache.keys();
          if (keys.length > COVER_MAX) await Promise.all(keys.slice(0, keys.length - COVER_MAX).map(k => cache.delete(k)));
        }
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(refresh); return hit; }
      return (await refresh) || Response.error();
    })());
    return;
  }
  if (new URL(req.url).origin !== self.location.origin) return; // never touch outside requests (weather)
  if (new URL(req.url).searchParams.has('nocache')) return; // version check (7.1): always go to the network, never serve the cached page
  const isPage = req.mode === 'navigate';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(isPage ? 'index.html' : req, { ignoreSearch: true });
    const refresh = fetch(req).then(res => {
      if (res && res.ok) cache.put(isPage ? 'index.html' : req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(refresh); return hit; }
    return (await refresh) || (isPage ? cache.match('index.html') : Response.error());
  })());
});
