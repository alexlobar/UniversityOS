/* University OS — rutas por hash (#/…). Funcionan igual con doble clic
   (file://) que publicadas. Cada vista vive en UOS.views y tiene
   { nav, title(params), render(params) → Node }. */
UOS.router = (function () {
  'use strict';

  const U = UOS.utils;

  const ROUTES = [
    { re: /^$/, view: 'dashboard', keys: [] },
    { re: /^asignaturas$/, view: 'subjects', keys: [] },
    { re: /^asignaturas\/([^/]+)(?:\/([a-z]+))?$/, view: 'subject', keys: ['id', 'tab'] },
    { re: /^evaluaciones$/, view: 'assessments', keys: [] },
    { re: /^expediente$/, view: 'transcript', keys: [] },
    { re: /^calendario(?:\/(\d{4}-\d{2}))?$/, view: 'calendar', keys: ['month'] },
    { re: /^calendario\/semana(?:\/(\d{4}-\d{2}-\d{2}))?$/, view: 'calendarWeek', keys: ['date'] },
    { re: /^ajustes$/, view: 'settings', keys: [] },
    { re: /^novedades$/, view: 'changelog', keys: [] },
    { re: /^plan$/, view: 'plan', keys: [] },
    { re: /^rendimiento$/, view: 'performance', keys: [] }
  ];

  let container = null;
  let current = null;
  let queued = false;
  const afterRender = [];

  function parse() {
    const raw = (location.hash || '').replace(/^#\/?/, '').replace(/\/$/, '');
    let path = raw;
    try { path = decodeURIComponent(raw); } catch (e) { /* hash mal formado: se usa tal cual */ }
    for (const r of ROUTES) {
      const m = r.re.exec(path);
      if (m) {
        const params = {};
        r.keys.forEach(function (k, i) { params[k] = m[i + 1] || null; });
        return { view: r.view, params: params, path: path };
      }
    }
    return { view: 'notFound', params: {}, path: path };
  }

  function go(path) {
    const target = '#/' + path;
    if (location.hash === target) render(true);
    else location.hash = target;
  }

  function render(reset) {
    queued = false;
    current = parse();
    const view = UOS.views[current.view] || UOS.views.notFound;
    let node;
    try {
      node = view.render(current.params);
    } catch (err) {
      console.error(err);
      node = UOS.ui.empty({ icon: 'alert', title: 'Esta pantalla ha fallado', text: String(err && err.message || err) });
    }
    UOS.ui.swap(container, node);
    const title = view.title ? view.title(current.params) : '';
    document.title = (title ? title + ' · ' : '') + 'University OS';
    if (reset) {
      window.scrollTo(0, 0);
      container.classList.remove('view--enter');
      void container.offsetWidth;            // reinicia la animación de entrada
      container.classList.add('view--enter');
    }
    afterRender.forEach(function (fn) { fn(current, view); });
  }

  /** Repintado agrupado: varios cambios en el mismo instante se pintan una vez. */
  function refresh() {
    if (queued || !container) return;      // antes de arrancar no hay nada que repintar
    queued = true;
    requestAnimationFrame(function () { render(false); });
  }

  function start(node) {
    container = node;
    window.addEventListener('hashchange', function () { UOS.ui.closeMenu(); UOS.ui.closeAll(); render(true); });
    render(true);
  }

  return {
    start, go, refresh,
    current: function () { return current; },
    onRender: function (fn) { afterRender.push(fn); },
    subjectHref: function (id, tab) { return '#/asignaturas/' + encodeURIComponent(id) + (tab ? '/' + tab : ''); }
  };
})();

UOS.views.notFound = {
  nav: null,
  title: function () { return 'No encontrada'; },
  render: function () {
    return UOS.ui.empty({
      icon: 'search', title: 'Esta página no existe',
      text: 'Puede que la asignatura se haya eliminado o que el enlace esté mal.',
      actions: [UOS.ui.link('#/', 'Ir al inicio', 'btn btn--primary')]
    });
  }
};
