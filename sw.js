/* Flousi service worker. Cache names are scoped to the "flousi-" prefix only. */
const VERSION = 'flousi-2026-12-27.3';
const CACHE = VERSION;
const ASSETS = ['./', './index.html', './styles.css', './app.js', './core.js', './i18n.js', './photos.js', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('flousi-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html', { cacheName: CACHE })
        .then((hit) => hit || fetch(req).catch(() => caches.match('./index.html', { cacheName: CACHE })))
    );
    return;
  }

  const key = url.origin + url.pathname;
  event.respondWith(
    caches.match(key, { cacheName: CACHE }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(key, copy));
      }
      return res;
    }).catch(() => hit))
  );
});
