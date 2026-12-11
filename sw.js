const V = '202612111703-mxjln3en';
const SHELL = ['./', 'index.html', 'styles.css?v=' + V, 'app.js?v=' + V, 'engine.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open('shell-' + V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== 'shell-' + V && k !== 'data' && k !== 'logos').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.pathname.includes('/data/')) {            // model data: network first (fresh after an update), cache when offline
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open('data').then((ca) => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
  } else if (u.hostname.endsWith('ncaa.com')) {   // logos: cache first
    e.respondWith(caches.open('logos').then((ca) => ca.match(e.request).then((m) => m || fetch(e.request).then((r) => { ca.put(e.request, r.clone()); return r; }))));
  } else if (u.origin === location.origin) {
    e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request)));
  }
});
