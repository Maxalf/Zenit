// Zenit service worker: cache dell'app per uso offline
const CACHE = 'zenit-v2';
const FILES = ['./', 'index.html', 'manifest.json', 'js/app.js', 'js/astro.js', 'js/calc.js', 'js/i18n.js', 'js/planner.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'js/astronomy.browser.min.js', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((resp) => {
    if (resp.ok && new URL(e.request.url).origin === location.origin) { const cp = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return resp;
  })));
});
