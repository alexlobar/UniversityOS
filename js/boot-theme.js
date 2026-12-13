/* Aplica el tema antes de pintar nada, para que no haya destello claro→oscuro.
   Va en un archivo aparte (no en línea) para que la política de seguridad
   (CSP) pueda prohibir cualquier script en línea. */
(function () {
  'use strict';
  var dark = false;
  try {
    var pref = localStorage.getItem('universityOS.theme') || 'auto';
    dark = pref === 'dark' || (pref === 'auto' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch (e) { /* almacenamiento bloqueado: tema claro */ }
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
