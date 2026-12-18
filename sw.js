// Sila service worker: fast, never boots to a blank screen. Same-origin only; feeds/APIs go straight to the network.
// Everything here is resolved against the service worker's own folder, so the same file works at the root and
// under a subpath like /sila-web/ without a second copy.
const BASE = new URL('./', self.location).pathname;
const CACHE = 'sila-v19';
const SHELL = [BASE, BASE + 'manifest.webmanifest', BASE + 'icons/icon-192.png', BASE + 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const put = (req, res) => { const ct = res && res.headers ? (res.headers.get('content-type') || '') : ''; const bad = /\/assets\//.test(req.url || '') && /text\/html/.test(ct); if (res && res.ok && !bad) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/__/')) return;
  if (req.mode === 'navigate') {
    // Network first with a 4s cap, then the cached shell, so a weak connection never leaves a white screen.
    e.respondWith(new Promise((resolve) => {
      let done = false; const fallback = () => caches.match(BASE).then((m) => m || new Response('<meta charset=utf-8><body style="font-family:sans-serif;text-align:center;padding:40px">Sila<br>لا يوجد اتصال الآن. جرّب تاني.', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
      const t = setTimeout(() => { if (!done) { done = true; fallback().then(resolve); } }, 4000);
      fetch(req).then((r) => { if (done) { put(BASE, r); return; } done = true; clearTimeout(t); put(BASE, r.clone()); resolve(r); }).catch(() => { if (!done) { done = true; clearTimeout(t); fallback().then(resolve); } });
    }));
    return;
  }
  if (url.pathname === BASE + 'snapshot.json' || url.pathname === BASE + 'snapshot-lite.json') { e.respondWith(fetch(req).then((r) => put(req, r)).catch(() => caches.match(req))); return; }
  // the fixed entry files must never come from cache, or a deploy would keep serving the old bundle
  if (url.pathname === BASE + 'assets/app.js' || url.pathname === BASE + 'assets/app.css') { e.respondWith(fetch(req).then((r) => put(req, r)).catch(() => caches.match(req))); return; }
  if (url.pathname.startsWith(BASE + 'assets/')) { e.respondWith(caches.match(req).then((m) => m || fetch(req).then((r) => put(req, r)))); return; }
  e.respondWith(caches.match(req).then((m) => { const net = fetch(req).then((r) => put(req, r)).catch(() => m); return m || net; }));
});

// Web push: the sender job posts {t, b, u}. Show it, and open the story link when tapped.
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = {}; }
  const title = d.t || 'Sila';
  e.waitUntil(self.registration.showNotification(title, { body: d.b || '', icon: BASE + 'icons/icon-192.png', badge: BASE + 'icons/icon-192.png', tag: d.k || 'sila', data: { u: d.u || '/' }, lang: d.l || undefined, dir: d.l === 'ar' ? 'rtl' : 'ltr' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const u = (e.notification.data && e.notification.data.u) || '/';
  let tu = u; try { const x = new URL(u, self.location.origin); x.searchParams.set('src', 'push'); tu = x.pathname + x.search + x.hash; } catch (_) { /* keep */ }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { for (const c of cs) { if ('focus' in c) { c.navigate(tu).catch(() => undefined); return c.focus(); } } return self.clients.openWindow(tu); }));
});
