// Hält die App im Gerät vor, damit sie ohne Netz startet. Einträge und Antworten des Abgleichs laufen nie hier durch.
const EIGENE = 'haushaltskasse-'; // unter derselben Adresse liegen andere Apps mit eigenen Vorräten
const VORRAT = `${EIGENE}4845393125`;
const DATEIEN = ['./', 'index.html', 'start.js', 'app.bin', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const WARTE_MS = 5000; // bei schlechtem Empfang startet die App dann aus dem Vorrat

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VORRAT).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((n) => Promise.all(n.filter((x) => x.startsWith(EIGENE) && x !== VORRAT).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/version.json') || url.searchParams.has('frisch')) return;
  // Nur im eigenen Vorrat suchen, nicht in denen der anderen Apps
  const vorrat = () => caches.open(VORRAT).then((c) => c.match(request, { ignoreSearch: true }).then((t) => t ?? (request.mode === 'navigate' ? c.match('index.html') : undefined)));
  const netz = () => { const stop = new AbortController(); const uhr = setTimeout(() => stop.abort(), WARTE_MS); return fetch(request.mode === 'navigate' ? new Request(request.url, { cache: 'no-cache' }) : new Request(request, { cache: 'no-cache' }), { signal: stop.signal }).finally(() => clearTimeout(uhr)); };
  if (request.mode === 'navigate' || request.destination === 'script' || url.pathname.endsWith('/app.bin')) {
    // Neues zuerst aus dem Netz; ohne Netz oder bei einem Fehler des Servers aus dem Vorrat.
    e.respondWith(netz().then((r) => { if (!r.ok) throw new Error(String(r.status)); const kopie = r.clone(); e.waitUntil(caches.open(VORRAT).then((c) => c.put(request, kopie)).catch(() => {})); return r; }).catch(() => vorrat().then((t) => t ?? Response.error())));
    return;
  }
  e.respondWith(vorrat().then((t) => t ?? fetch(request)));
});
