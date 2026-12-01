// Service worker PWA — cache sécurisé et robuste aux déploiements.
// Règles :
//  - /api/*  : toujours réseau (pas de cache, données fraîches).
//  - /assets/* (fichiers de build hachés) : cache-first (stables, invalidables naturellement).
//  - HTML et autres : network-first (l'HTML n'est JAMAIS mis en cache, pour
//    éviter qu'un index.html ancien ne pointe vers un bundle supprimé → écran blanc).
const CACHE = 'ntl-gestion-caisse-v6';
const STATIC_ASSETS = ['/manifest.webmanifest', '/ntl-icon-192.png', '/ntl-icon-512.png', '/ntl-icon-maskable-512.png', '/ntl-icon-180.png', '/ntl-logo.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(STATIC_ASSETS)).catch(() => {}).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      ),
      self.clients.claim(),
    ])
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;

  // API : toujours réseau, aucune mise en cache.
  if (url.pathname.startsWith('/api/')) return;

  // Assets de build hachés : cache-first, réseau au besoin.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(e.request).then(
        (cached) =>
          cached ||
          fetch(e.request)
            .then((res) => {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(e.request, copy));
              return res;
            })
            .catch(() => cached)
      )
    );
    return;
  }

  // HTML et ressources dynamiques : network-first, fallback sur l'index.html.
  e.respondWith(
    fetch(e.request)
      .then((res) => res)
      .catch(() => caches.match(e.request).then((cached) => cached || caches.match('/index.html')))
  );
});
