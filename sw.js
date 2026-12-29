// Hält die App im Gerät vor. Geöffnet wird immer sofort aus diesem Vorrat, ohne auf das Netz zu warten.
// Neue Versionen holt der Browser im Hintergrund: Diese Datei enthält den Stempel der Version. Ändert sie sich, legt
// „install“ den neuen Vorrat vollständig und geprüft an. Beim nächsten Öffnen läuft dann die neue Version.
// Einträge und Antworten des Abgleichs laufen nie hier durch.
const EIGENE = 'haushaltskasse-'; // unter derselben Adresse liegen andere Apps mit eigenen Vorräten
const STEMPEL = '2e011e48c3';
const VORRAT = EIGENE + STEMPEL;

async function hole(datei, pruef) {
  const r = await fetch(`${datei}?frisch=${STEMPEL}`, { cache: 'no-store' });
  const inhalt = await r.arrayBuffer();
  const summe = [...new Uint8Array(await crypto.subtle.digest('SHA-256', inhalt))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (!r.ok || summe !== pruef) throw new Error(`${datei} ist noch nicht verteilt`);
  return [datei, inhalt, { headers: { 'Content-Type': r.headers.get('Content-Type') ?? '' } }];
}
// Kurz nach dem Hochladen sind noch nicht alle Dateien überall angekommen. Alt und neu dürfen sich nicht mischen:
// Passt eine Prüfsumme nicht, bleibt die bisherige Version, und der Browser versucht es beim nächsten Öffnen wieder.
async function fuelle() {
  const stand = await (await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })).json();
  if (stand.stempel !== STEMPEL) throw new Error('version.json passt noch nicht');
  const dateien = await Promise.all(Object.entries(stand.pruef).map(([datei, pruef]) => hole(datei, pruef)));
  const vorrat = await caches.open(VORRAT);
  await Promise.all(dateien.map(([datei, inhalt, kopf]) => vorrat.put(datei, new Response(inhalt, kopf))));
}
async function raeumeAuf() {
  const alte = (await caches.keys()).filter((name) => name.startsWith(EIGENE) && name !== VORRAT);
  await Promise.all(alte.map((name) => caches.delete(name)));
  await self.clients.claim();
}
async function antworte(request) {
  const vorrat = await caches.open(VORRAT); // nur der eigene, nicht die der anderen Apps
  const da = await vorrat.match(request.mode === 'navigate' ? 'index.html' : request, { ignoreSearch: true });
  return da ?? fetch(request);
}

self.addEventListener('install', (e) => e.waitUntil(fuelle().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(raeumeAuf()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const fremd = e.request.method !== 'GET' || url.origin !== self.location.origin;
  if (fremd || url.pathname.endsWith('/version.json') || url.searchParams.has('frisch')) return;
  e.respondWith(antworte(e.request));
});
