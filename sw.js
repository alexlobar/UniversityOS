/* University OS — service worker: la app funciona sin conexión.
   La versión debe coincidir con VERSION en js/core/utils.js y data-build en index.html.
   Cambiar CACHE es lo que obliga al móvil a descargar la versión nueva. */
const PREFIX = 'university-os-v';
const CACHE = PREFIX + '1.18.0';
const ASSETS = [
  './', './index.html', './manifest.json', './icon.svg',
  './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png',
  './css/tokens.css', './css/base.css', './css/components.css',
  './css/comunes.css', './css/inicio.css', './css/asignaturas.css', './css/estudio.css', './css/calendario.css', './css/expediente.css', './css/ajustes.css',
  './js/boot-theme.js',
  './js/core/almacen.js', './js/core/utils.js', './js/core/icons.js', './js/core/db.js', './js/core/store.js',
  './js/core/calc.js', './js/core/zip.js', './js/core/extract.js', './js/core/ics.js', './js/core/ui.js', './js/core/router.js',
  './js/views/subjects.js', './js/views/topics.js', './js/views/documents.js',
  './js/views/tables.js', './js/views/averages.js', './js/views/repeat.js', './js/views/notes.js', './js/views/assessments.js', './js/views/grades.js', './js/views/transcript.js', './js/views/plan.js', './js/views/performance.js', './js/views/attendance.js', './js/views/course.js', './js/views/timetable.js', './js/views/career.js', './js/views/changelog.js', './js/views/study.js', './js/views/calendar.js',
  './js/views/search.js', './js/views/dashboard.js', './js/views/settings.js',
  './js/app.js'
];

self.addEventListener('install', function (event) {
  // Se descarga todo y se comprueba ANTES de guardar nada: un archivo vacío
  // (publicación a medias) se quedaría en la caché para siempre, porque volver a
  // subirlo bien no cambia este sw.js. Si algo falla, no se instala y el
  // navegador lo reintenta en la próxima visita.
  event.waitUntil(Promise.all(ASSETS.map(function (u) {
    // 'reload' salta la caché HTTP del navegador (GitHub Pages da 10 min):
    // así no se cuela un archivo de la versión anterior en la caché nueva.
    return fetch(new Request(u, { cache: 'reload' })).then(function (res) {
      if (!res.ok) throw new Error(u + ': ' + res.status);
      return res.clone().blob().then(function (b) {
        if (!b.size) throw new Error(u + ' está vacío');
        return [u, res];
      });
    });
  }))
    .then(function (pairs) {
      return caches.open(CACHE).then(function (c) {
        return Promise.all(pairs.map(function (p) { return c.put(p[0], p[1]); }));
      });
    })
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
  // Solo en la caché de esta app y por dirección exacta. Con ignoreSearch el navegador
  // recorre la caché entera en cada archivo: con casi 50, abrir tardaba muchos segundos.
  event.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req).then(function (hit) {
      const url = new URL(req.url);
      return hit || (url.search ? c.match(url.origin + url.pathname) : undefined);
    });
  }).then(function (cached) {
    if (cached) return cached;
    return fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic' && res.headers.get('content-length') !== '0') {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      if (req.mode === 'navigate') return caches.open(CACHE).then(function (c) { return c.match('./index.html'); });
      throw new Error('Sin conexión');
    });
  }));
});
