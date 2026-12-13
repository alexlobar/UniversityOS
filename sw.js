/* University OS — service worker: la app funciona sin conexión.
   La versión debe coincidir con VERSION en js/core/utils.js y data-build en index.html.
   Cambiar CACHE es lo que obliga al móvil a descargar la versión nueva. */
const PREFIX = 'university-os-v';
const CACHE = PREFIX + '1.1.0';
const ASSETS = [
  './', './index.html', './manifest.json', './icon.svg',
  './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png',
  './css/tokens.css', './css/base.css', './css/components.css', './css/views.css',
  './js/boot-theme.js',
  './js/core/utils.js', './js/core/icons.js', './js/core/db.js', './js/core/store.js',
  './js/core/calc.js', './js/core/zip.js', './js/core/ics.js', './js/core/ui.js', './js/core/router.js',
  './js/views/subjects.js', './js/views/topics.js', './js/views/documents.js',
  './js/views/notes.js', './js/views/assessments.js', './js/views/study.js', './js/views/calendar.js',
  './js/views/search.js', './js/views/dashboard.js', './js/views/settings.js',
  './js/app.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE)
    // 'reload' salta la caché HTTP del navegador (GitHub Pages da 10 min):
    // así no se cuela un archivo de la versión anterior en la caché nueva.
    .then(function (c) { return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys()
    // Borra solo cachés PROPIAS antiguas: el almacén de cachés es de todo
    // alexlobar.github.io y borrar "todo lo que no sea CACHE" vaciaría la
    // caché offline de las otras apps.
    .then(function (keys) {
      return Promise.all(keys
        .filter(function (k) { return k.indexOf(PREFIX) === 0 && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    })
    .then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(req, { ignoreSearch: true }).then(function (cached) {
    if (cached) return cached;
    return fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      if (req.mode === 'navigate') return caches.match('./index.html');
      throw new Error('Sin conexión');
    });
  }));
});
