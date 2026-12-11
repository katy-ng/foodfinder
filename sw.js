// Food Finders service worker: offline support.
// Pages, app code, and events.json are network-first (so daily rebuilds arrive when online, cached copy works offline).
// Fonts, manifest, and icons are cache-first (they rarely change).
const CACHE = 'foodfinders-v4';
const ASSETS = [
  '.',
  'index.html',
  'app.html',
  'app.css',
  'app.js',
  'events.json',
  'manifest.webmanifest',
  'fonts/bitter-latin-var.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function cachePut(request, response) {
  const copy = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, copy));
  return response;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') {
    // network-first for the page itself
    e.respondWith(
      fetch(e.request)
        .then((res) => cachePut(e.request, res))
        .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))),
    );
    return;
  }

  if (/\/(app\.(css|js)|events\.json)$/.test(url.pathname)) {
    // network-first for the mobile app's code and data
    e.respondWith(
      fetch(e.request)
        .then((res) => (res.ok ? cachePut(e.request, res) : res))
        .catch(() => caches.match(e.request, { ignoreSearch: true })),
    );
    return;
  }

  // cache-first for everything else
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => cachePut(e.request, res))),
  );
});