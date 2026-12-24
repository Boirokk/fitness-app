/*
 * Keeps the app shell and the last data it saw, so it opens without a connection to the NAS.
 * Browsers only run this over HTTPS (or localhost). Over plain HTTP the app still works, online only.
 */
const SHELL = 'fitness-shell-v1';
const DATA = 'fitness-data-v1';
const EXTRA = ['/theme.js', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];

async function cacheShell() {
  const res = await fetch('/', { cache: 'no-store' });
  if (!res.ok) throw new Error('shell unavailable');
  const html = await res.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const cache = await caches.open(SHELL);
  await cache.addAll([...assets, ...EXTRA]);
  await cache.put('/', res);
  const keep = new Set(['/', ...assets, ...EXTRA]);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/assets/') && !keep.has(path) && !/\.woff2$/.test(path)) await cache.delete(req);
  }
}

self.addEventListener('install', (e) => e.waitUntil(cacheShell().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  if (e.data === 'clear-data') e.waitUntil(caches.delete(DATA));
});

const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

async function networkFirst(req, name, key, ms) {
  const cache = await caches.open(name);
  try {
    const res = await timeout(fetch(req), ms);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') {
    e.respondWith(networkFirst(request, SHELL, '/', 4000).then((r) => { if (r.ok) e.waitUntil(cacheShell().catch(() => {})); return r; }));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/uploads/') || EXTRA.includes(url.pathname)) {
    e.respondWith(caches.open(SHELL).then(async (c) => {
      const hit = await c.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) await c.put(request, res.clone());
      return res;
    }));
    return;
  }
  // Live state and downloads must never come from a cache.
  if (url.pathname.startsWith('/api/') && !/^\/api\/(live|auth|health|export|backups)/.test(url.pathname)) {
    url.searchParams.delete('today');
    e.respondWith(networkFirst(request, DATA, url.pathname + url.search, 6000));
  }
});
