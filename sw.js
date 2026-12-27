// App files: network first, so updates arrive, with a saved copy for no-signal holes.
// Satellite images: saved copy first, since they rarely change.
const APP = 'fb-app-v11', IMG = 'fb-imagery';
const FILES = ['./', 'index.html', 'app.js', 'core.js', 'handicap.js', 'compass.js', 'style.css', 'data/bay-area.json', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'manifest.webmanifest', 'icon-180.png', 'hero.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fb-app-') && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname.endsWith('nationalmap.gov')) {
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(u.href); if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok && (r.headers.get('content-type') || '').startsWith('image/')) c.put(u.href, r.clone()).catch(() => {});
      return r;
    }));
  } else if (u.origin === location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(APP), hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
      if (!hit) return net;
      net.catch(() => {});
      return Promise.race([net.catch(() => hit), new Promise(ok => setTimeout(ok, 2500, hit))]);
    })());
  }
});
