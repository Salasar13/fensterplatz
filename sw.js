// Offline: files are stored on install; code comes from the network first, everything else from the cache first.
const C = 'fensterplatz-2';
const F = ['./', 'app.js', 'logic.js', 'scene.js', 'map.js', 'plane.js', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-180.png',
  'lib/three-2.min.js', 'lib/world/index.js', 'lib/world/base.webp', 'lib/host-grotesk-latin-wght-normal.woff2', 'lib/host-grotesk-latin-ext-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('fensterplatz-') && !x.startsWith('fensterplatz-karte') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/world\/\d/.test(u.pathname)) return; // map.js keeps the map tiles itself
  const key = e.request.mode === 'navigate' ? './' : e.request;
  const net = () => fetch(e.request.mode === 'navigate' ? u.href : e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(key, copy))); } return r; });
  const stored = () => caches.open(C).then(c => c.match(key));
  e.respondWith(u.pathname.includes('/lib/') || u.pathname.includes('/icons/') ? stored().then(r => r || net()) : net().catch(() => stored().then(r => r || Response.error())));
});
