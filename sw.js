/* sw.js — offline shell for Pet Records.
   Policy: HTML = network-first (never stale when online), data.js = network-first with a
   cached fallback, everything else = cache-first. ?v= stamps are ignored when matching. */
const CACHE = 'pet-records-v1';
const SHELL = [
  '/', '/index.html', '/styles.css', '/app-core.js', '/app-ui.js', '/data.js',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isData(url) { return /\/data\.js$/.test(url.pathname); }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // page loads: fresh when online, cached when not
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('/index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('/index.html', { ignoreSearch: true }))
    );
    return;
  }

  // the sheet snapshot: always try the network first
  if (isData(url)) {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('/data.js', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('/data.js', { ignoreSearch: true }))
    );
    return;
  }

  // static assets: cache first
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
    })
  );
});
