// Old location retired: remove this service worker and its caches, then send open pages to the new URL.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) await caches.delete(k); await self.registration.unregister(); for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate('https://logstar6.github.io/wvb/'); })()); });
