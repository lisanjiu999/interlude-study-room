const CACHE_NAME = 'interlude-seabreeze-v3';
const PRECACHE = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', '/scene/room-pack.json', '/scene/sofa.webp',
  '/scene/hydrangeas.bin', '/scene/bay-sky.webp', '/scene/sofa-current.png', '/scene/computer-current.png',
  '/scene/sofa-empty.webp', '/scene/computer-empty.webp', '/scene/sofa-night.webp', '/scene/computer-night.webp'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  // Never intercept ranged audio/media streams (206 Partial Content).
  if (request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/audio/') || url.pathname.startsWith('/voice/') || url.pathname.startsWith('/vision/')) {
    return;
  }

  // Network-first for HTML & JSON configs; stale-while-revalidate for static assets.
  if (request.mode === 'navigate' || url.pathname.endsWith('.json')) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then(cached => cached || caches.match('/index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      const network = fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
