/* Barber Franks: funciona sin internet para ver la página. Las citas siempre se consultan en línea. */
const V = 'bf-v1';
const BASE = ['/', '/index.html', '/app.js', '/tailwind.css', '/qrcode.js', '/logo.png', '/frank.jpg', '/manifest.webmanifest', '/fa/css/all.min.css'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.allSettled(BASE.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(r).then((res) => { if (res.ok) { const copia = res.clone(); caches.open(V).then((c) => c.put(r, copia)); } return res; })
      .catch(() => caches.match(r).then((x) => x || (r.mode === 'navigate' ? caches.match('/index.html') : Response.error())))
  );
});
