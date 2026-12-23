// Service Worker: zeigt Push-Nachrichten (FCM Web Push) an und öffnet beim Antippen die richtige Stelle der App.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let raw = {};
  try { raw = e.data ? e.data.json() : {}; } catch { raw = {}; }
  const d = raw.data || raw;
  const n = raw.notification || {};
  // Ab dem Neustart am 1.1.2027 mit dem neuen App-Zeichen
  const pre = Date.now() >= Date.UTC(2026, 11, 31, 23) ? 'neu-' : '';
  const title = d.title || n.title || 'Streak';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || n.body || '',
    icon: `${pre}icon-192.png`,
    badge: `${pre}badge-72.png`,
    data: { link: d.link || '#/' },
    // Gleicher tag: die neue Erinnerung ersetzt die alte, statt sich darunter zu stapeln
    ...(d.tag ? { tag: d.tag, renotify: true } : {}),
  }));
});

// Ziel kurz merken: Falls die App beim Antippen geschlossen war, holt sie es sich beim Start ab
const LINK_CACHE = `streak-open-link:${self.registration.scope}`; // Test-App und echte App getrennt
async function rememberLink(link) {
  try {
    const c = await caches.open(LINK_CACHE);
    await c.put('/pending-link', new Response(JSON.stringify({ link, at: Date.now() })));
  } catch { /* egal */ }
}
async function takeLink() {
  try {
    const c = await caches.open(LINK_CACHE);
    const r = await c.match('/pending-link');
    if (!r) return null;
    await c.delete('/pending-link');
    const { link, at } = await r.json();
    return Date.now() - at < 2 * 60 * 1000 ? link : null; // nur frische Ziele
  } catch {
    return null;
  }
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = e.notification.data?.link || '#/';
  const url = new URL(self.registration.scope).href + link;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      // Test-App und echte App liegen unter derselben Adresse: die echte darf nicht die Test-App nach vorn holen
      const rest = c.url.slice(self.registration.scope.length);
      if (c.url.startsWith(self.registration.scope) && !rest.startsWith('test/')) {
        // App läuft schon: nach vorne holen und direkt hinspringen
        await c.focus();
        c.postMessage({ type: 'open', link });
        return;
      }
    }
    // App war zu: Ziel merken (falls das Handy die Adresse beim Öffnen nicht mitgibt) und öffnen
    await rememberLink(link);
    await self.clients.openWindow(url);
  })());
});

// Die App fragt beim Start, ob sie wegen einer Benachrichtigung geöffnet wurde
self.addEventListener('message', (e) => {
  if (e.data?.type === 'take-link') {
    e.waitUntil(takeLink().then((link) => e.source?.postMessage({ type: 'open', link })));
  }
});
