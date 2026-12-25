/* Lo primero que se ejecuta, antes de pintar nada:
   1. Aplica el tema, para que no haya destello claro→oscuro.
   2. Al terminar de cargar la página, comprueba que han llegado todas las piezas
      de la app. Si falta alguna o llegó vacía (una publicación a medias, una
      descarga cortada), lo explica en vez de dejar la pantalla en blanco.
      Los errores al arrancar con todo cargado los explica app.js.
   Va en un archivo aparte (no en línea) para que la política de seguridad
   (CSP) pueda prohibir cualquier script en línea. No usa nada de UOS. */
(function () {
  'use strict';
  var dark = false, pref = 'auto';
  try {
    pref = localStorage.getItem('universityOS.theme') || 'auto';
    dark = pref === 'dark' || (pref === 'auto' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch (e) { /* almacenamiento bloqueado: tema claro */ }
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  if (pref === 'paper') document.documentElement.setAttribute('data-paper', '');
  // Color principal, letra y densidad (Ajustes → Apariencia), también antes de pintar.
  try {
    var look = JSON.parse(localStorage.getItem('universityOS.look') || '{}') || {};
    var safe = function (v, re, def) { return typeof v === 'string' && re.test(v) ? v : def; };
    document.documentElement.setAttribute('data-accent', safe(look.accent, /^[a-z]{3,12}$/, 'indigo'));
    document.documentElement.setAttribute('data-text', safe(look.text, /^[a-z]{3,12}$/, 'normal'));
    document.documentElement.setAttribute('data-density', safe(look.density, /^[a-z]{3,12}$/, 'comfy'));
  } catch (e) { /* sin aspecto guardado */ }

  // [archivo, lo que deja en UOS]. Mantener al día al añadir un script en index.html.
  var PARTS = [
    ['js/core/utils.js', 'utils'], ['js/core/icons.js', 'icons'], ['js/core/db.js', 'db'],
    ['js/core/store.js', 'store'], ['js/core/calc.js', 'calc'], ['js/core/zip.js', 'zip'], ['js/core/extract.js', 'extract'],
    ['js/core/ics.js', 'ics'], ['js/core/ui.js', 'ui'], ['js/core/router.js', 'router'],
    ['js/views/tables.js', 'feature.tables'], ['js/views/averages.js', 'feature.averages'], ['js/views/repeat.js', 'feature.repeat'], ['js/views/career.js', 'feature.career'],
    ['js/views/subjects.js', 'feature.subjects'], ['js/views/topics.js', 'feature.topics'],
    ['js/views/documents.js', 'feature.documents'], ['js/views/notes.js', 'feature.notes'],
    ['js/views/assessments.js', 'feature.assessments'], ['js/views/grades.js', 'feature.grades'],
    ['js/views/transcript.js', 'feature.transcript'],
    ['js/views/plan.js', 'feature.plan'], ['js/views/performance.js', 'feature.performance'], ['js/views/attendance.js', 'feature.attendance'], ['js/views/course.js', 'feature.course'], ['js/views/timetable.js', 'feature.timetable'],
    ['js/views/changelog.js', 'feature.changelog'],
    ['js/views/study.js', 'feature.study'],
    ['js/views/calendar.js', 'feature.calendar'], ['js/views/search.js', 'feature.search'],
    ['js/views/dashboard.js', 'views.dashboard'], ['js/views/settings.js', 'feature.settings'],
    ['js/app.js', 'app']
  ];

  function has(path) {
    var o = window.UOS;
    var keys = path.split('.');
    for (var i = 0; i < keys.length; i++) {
      if (!o) return false;
      o = o[keys[i]];
    }
    return !!o;
  }

  function missingParts() {
    var out = [];
    for (var i = 0; i < PARTS.length; i++) if (!has(PARTS[i][1])) out.push(PARTS[i][0]);
    var links = document.querySelectorAll('link[rel="stylesheet"]');
    for (var j = 0; j < links.length; j++) {
      try {
        // Con doble clic (file://) el navegador no deja leer las reglas: se salta.
        if (links[j].sheet && links[j].sheet.cssRules.length === 0) out.push(links[j].getAttribute('href'));
      } catch (e) { /* no comprobable */ }
    }
    return out;
  }

  function showIncomplete(missing) {
    var root = document.getElementById('app') || document.body;
    while (root.firstChild) root.removeChild(root.firstChild);
    root.className = '';
    var box = document.createElement('div');
    box.className = 'startup-error';
    // Por si falta también el CSS: lo mínimo para que se lea.
    box.style.maxWidth = '560px';
    box.style.margin = '10vh auto';
    box.style.padding = '24px';
    box.style.fontFamily = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    box.style.lineHeight = '1.5';
    function add(tag, text, cls) {
      var n = document.createElement(tag);
      n.textContent = text;
      if (cls) n.className = cls;
      box.appendChild(n);
      return n;
    }
    add('h1', 'University OS no se ha cargado entera');
    add('p', 'Falta parte de la app en este dispositivo: algún archivo no se ha descargado o ha llegado vacío. Tus datos no se han tocado y siguen guardados en este navegador; no borres los datos de navegación.');
    add('p', 'Recarga dentro de unos minutos. Si acabas de publicar una versión nueva, comprueba que todos los archivos se subieron con contenido.');
    var btn = add('button', 'Recargar', 'btn btn--primary');
    btn.type = 'button';
    btn.style.alignSelf = 'flex-start';
    btn.addEventListener('click', function () { location.reload(); });
    // Si falta utils.js, todo lo demás falla detrás: la lista lo deja ver.
    var pre = add('pre', 'Sin cargar:\n' + missing.join('\n'));
    pre.style.whiteSpace = 'pre-wrap';
    pre.style.fontSize = '12px';
    root.appendChild(box);
  }

  window.addEventListener('load', function () {
    var missing = missingParts();
    if (missing.length) showIncomplete(missing);
  });
})();
