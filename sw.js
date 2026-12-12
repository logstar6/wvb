const V = '202612121003-mxkmdk7l';
const SHELL = ['./', 'index.html', 'styles.css?v=' + V, 'app.js?v=' + V, 'engine.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open('shell-' + V).then((c) => c.addAll(SHELL)).catch(() => {})); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== 'shell-' + V && k !== 'data' && k !== 'logos').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Network first for everything from this site (always fresh when online), cache only as the offline fallback.
const netFirst = (req, cacheName) => fetch(req, { cache: 'no-cache' }).then((r) => { if (r.ok) { const c = r.clone(); caches.open(cacheName).then((ca) => ca.put(req, c)); } return r; }).catch(() => caches.match(req, { ignoreSearch: req.mode === 'navigate' }));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname.endsWith('ncaa.com')) {   // logos: cache first
    e.respondWith(caches.open('logos').then((ca) => ca.match(e.request).then((m) => m || fetch(e.request).then((r) => { ca.put(e.request, r.clone()); return r; }))));
  } else if (u.origin === location.origin) {
    e.respondWith(netFirst(e.request, u.pathname.includes('/data/') ? 'data' : 'shell-' + V));
  }
});
