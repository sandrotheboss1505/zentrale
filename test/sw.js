/* ZENTRALE · Service Worker (aus sw.vorlage.js, Version setzt bauen.py)
 * Die Seite selbst: erst Netz, ohne Netz aus dem Speicher. So kommt jede neue Version sofort,
 * und offline öffnet die App trotzdem. Daten laufen nie über den Service Worker (POST an Apps Script).
 * Seit 05.12.2026 Erinnerungen: die Push Nachricht ist leer, Titel und Text holt der Service Worker mit seinem Zeichen (erinnernText). */
const VORSILBE = 'zentrale-test-';
const CACHE = VORSILBE + '202612311831';
const HUELLE = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const NETZ_MS = 1500;
const ERN_CACHE = VORSILBE + 'ern', ERN_KEY = 'ern.json';   // { api, t }, bleibt bei neuer Version (activate löscht nur Versionsnummern)

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(HUELLE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== CACHE && new RegExp('^' + VORSILBE + '\\d+$').test(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // cache: 'no-cache' fragt GitHub jedes Mal, ob es Neues gibt (sonst hält der Browser die Seite bis zu 10 Minuten, max-age=600).
  // Unverändert antwortet GitHub kurz mit 304, das kostet kaum etwas.
  let ablegen = null;
  let schlecht = null;   // 24.12.2026 (03-06): Fehlerseite von GitHub (404, 503) weder ablegen noch zeigen, solange eine gute Kopie da ist
  const netz = fetch(r, { cache: 'no-cache' }).then(antwort => {
    if (!antwort.ok) { schlecht = antwort; throw new Error('Antwort ' + antwort.status); }
    const kopie = antwort.clone();
    ablegen = caches.open(CACHE).then(c => c.put(r, kopie)).catch(() => {});
    return antwort;
  });
  const speicher = () => caches.match(r).then(x => x || caches.match('index.html'));
  e.respondWith(new Promise((ok, nein) => {
    let fertig = false;
    const gib = x => { if (!fertig && x) { fertig = true; ok(x); } };
    const uhr = setTimeout(() => speicher().then(gib), NETZ_MS);   // Netz hängt: Seite aus dem Speicher (gibt es noch keine, weiter warten)
    netz.then(a => { clearTimeout(uhr); gib(a); }, () => {
      clearTimeout(uhr);
      speicher().then(x => { if (x) gib(x); else if (schlecht) gib(schlecht); else if (!fertig) nein(new TypeError('Kein Netz und nichts im Speicher')); });
    });
  }));
  e.waitUntil(netz.then(() => ablegen, () => {}));   // auch nach der Antwort aus dem Speicher fertig laden, damit die neue Seite beim nächsten Öffnen da ist
});

/* ── Erinnerungen (seit 05.12.2026) ── */
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.art !== 'ern' || typeof d.api !== 'string' || !d.t) return;
  e.waitUntil(caches.open(ERN_CACHE).then(c => c.put(ERN_KEY, new Response(JSON.stringify({ api: d.api, t: d.t }), { headers: { 'Content-Type': 'application/json' } }))));
});
function ernText() {
  return caches.open(ERN_CACHE).then(c => c.match(ERN_KEY)).then(r => (r ? r.json() : null)).then(z => {
    if (!z || !z.api || !z.t) return null;
    return fetch(z.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: 'erinnernText', t: z.t }) })
      .then(r => r.json()).then(a => (a && a.daten && a.daten.titel ? a.daten : null));
  }).catch(() => null);
}
self.addEventListener('push', e => {
  // iPhone verlangt zu jeder Push Nachricht eine Mitteilung: ohne Antwort vom Server eine allgemeine
  e.waitUntil(ernText().then(d => {
    const zahl = d ? Number(d.zahl) || 0 : null;
    if (zahl != null && self.navigator.setAppBadge) { try { (zahl ? self.navigator.setAppBadge(zahl) : self.navigator.clearAppBadge()).catch(() => {}); } catch (x) { /* egal */ } }
    return self.registration.showNotification(d ? d.titel : 'Einträge fehlen', { body: d ? d.text : 'Öffne die Zentrale', tag: 'zentrale-ern', icon: 'icon-192.png', data: { auf: !(d && d.titel === 'Jetzt dran') } });
  }));
});
/* Antippen (29.12.2026): öffnet die App gleich mit dem Blatt Eintragen (app/tag/erinnern.js, ernWunschSetzen). Bei "Jetzt dran" (Task) nur die App */
self.addEventListener('notificationclick', e => {
  const auf = !!(e.notification.data && e.notification.data.auf);
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const f = l.find(c => 'focus' in c);
    if (!f) return self.clients.openWindow(auf ? './#eintragen' : './');
    if (auf) f.postMessage({ art: 'ernAuf' });
    return f.focus();
  }));
});
