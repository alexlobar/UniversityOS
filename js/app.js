/* University OS — arranque, shell (barra lateral y barra inferior), PWA y avisos. */
UOS.app = (function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, ui = UOS.ui, el = U.el;
  const REQUIRED_IDS = ['app', 'view', 'banners', 'sidebarSubjects', 'toasts'];

  let installPrompt = null;
  let refreshQueued = false;

  /* ── Arranque ────────────────────────────────────────────── */

  async function boot() {
    ui.init();
    I.hydrate();
    listenInstall();                   // antes del manifest, o el aviso de instalar se pierde

    const res = await S.load();
    ui.applyTheme(S.settings().theme);
    paintLook();
    ui.onSystemTheme(function () { if (S.settings().theme === 'auto') { ui.applyTheme('auto'); paintThemeButton(); } });

    S.subscribe(onStoreEvent);
    UOS.db.setHandlers({
      versionChange: function () { banner('Hay una versión más nueva de University OS abierta en otra pestaña. Recarga esta para seguir.', 'warning', true); },
      blocked: function () { ui.toast('Cierra las otras pestañas de University OS para terminar de actualizar.', { type: 'error' }); }
    });

    renderSidebar();
    renderTabbar();
    paintThemeButton();
    UOS.feature.study.paintTimer();
    UOS.router.onRender(updateNav);
    UOS.router.start(document.getElementById('view'));
    bind();

    linkManifest();
    registerServiceWorker();
    requestPersist();

    if (!res.ok) {
      banner('Este navegador no permite guardar datos (¿navegación privada?). Puedes usar la app, pero lo que hagas se perderá al cerrarla.', 'danger');
    } else {
      setTimeout(backupReminder, 1500);
      setTimeout(UOS.feature.changelog.announce, 600);
    }
    checkBuildMatch();                 // el último, para que se vea aunque haya otro aviso
    setTimeout(UOS.extract.start, 2500);   // leer el texto de los documentos, sin estorbar al arranque
  }

  function start() {
    try {
      boot().catch(showStartupError);
    } catch (err) {
      showStartupError(err);
    }
  }

  /** Una pantalla muerta parece pérdida de datos: se explica qué pasa y qué no hacer. */
  function showStartupError(err) {
    console.error(err);
    const root = document.getElementById('app') || document.body;
    while (root.firstChild) root.removeChild(root.firstChild);
    root.className = '';               // fuera la rejilla del shell: el mensaje ocupa todo el ancho
    const box = document.createElement('div');
    box.className = 'startup-error';
    const add = function (tag, text, cls) {
      const n = document.createElement(tag);
      n.textContent = text;
      if (cls) n.className = cls;
      box.appendChild(n);
      return n;
    };
    add('h1', 'University OS no ha podido arrancar');
    add('p', 'Tus datos siguen guardados en este navegador. No borres los datos de navegación.');
    add('p', 'Prueba a recargar forzando (Ctrl+F5, o cierra y abre la app). Si sigue fallando, copia este error:');
    add('pre', String(err && (err.stack || err.message) || err));
    const btn = add('button', 'Recargar', 'btn btn--primary');
    btn.type = 'button';
    btn.addEventListener('click', function () { location.reload(); });
    root.appendChild(box);
  }

  /* ── Eventos del store ───────────────────────────────────── */

  function onStoreEvent(type, detail) {
    if (type === 'write-error') {
      const e = detail.error || {};
      const quota = e.name === 'QuotaExceededError' || /quota/i.test(e.message || '');
      ui.toast(quota
        ? 'No hay espacio suficiente para guardar. Borra documentos que no uses o libera espacio en el dispositivo.'
        : 'No se ha podido guardar el último cambio (' + (e.message || e.name || 'error') + ').', { type: 'error' });
      return;
    }
    if (type === 'remote') {           // otra pestaña ha guardado algo y ya se ha vuelto a leer
      ui.applyTheme(S.settings().theme);
      ui.noticeForms('Han cambiado datos en otra pestaña mientras tenías esto abierto. Si guardas, se queda lo que pone aquí; para ver lo nuevo, cierra y vuelve a abrir.');
    }
    if (type === 'texts') return;      // texto sacado de un documento: no cambia nada de lo que se ve
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(function () {
      refreshQueued = false;
      renderSidebar();
      renderTabbar();
      paintLook();
      paintThemeButton();
      UOS.feature.study.paintTimer();
      UOS.router.refresh();
      ui.refreshModals();
    });
  }

  /* ── Shell ───────────────────────────────────────────────── */

  function renderSidebar() {
    const box = document.getElementById('sidebarSubjects');
    if (!box) return;
    const cur = UOS.router.current();
    const list = S.subjects({ archived: false });
    U.clear(box);
    if (!list.length) {
      box.appendChild(el('p', { class: 'side-empty', text: 'Aún no hay asignaturas.' }));
      return;
    }
    list.forEach(function (s) {
      const active = cur && cur.view === 'subject' && cur.params.id === s.id;
      box.appendChild(el('a', {
        class: 'side-subject' + (active ? ' is-active' : ''), href: UOS.router.subjectHref(s.id),
        'aria-current': active ? 'page' : null, title: s.name
      }, [ui.dot(U.colorHex(s.color)), el('span', { text: s.name })]));
    });
  }

  /** Barra inferior del móvil: los 4 botones elegidos en Ajustes y, siempre al final, Ajustes. */
  let tabbarKey = '';
  let activeNav = null;
  function renderTabbar() {
    const bar = document.querySelector('.tabbar');
    if (!bar) return;
    const ids = S.settings().tabbar;
    const key = ids.join(',');
    if (key === tabbarKey) return;
    tabbarKey = key;
    U.clear(bar);
    ids.concat(['settings']).forEach(function (id) {
      const it = id === 'settings' ? { id: 'settings', name: 'Ajustes', icon: 'sliders', href: '#/ajustes' } : U.byId(U.NAV_ITEMS, id);
      const kids = [I.get(it.icon, 20), el('span', { text: it.name })];
      bar.appendChild(it.href
        ? el('a', { class: 'tabbar__item' + (activeNav === it.id ? ' is-active' : ''), href: it.href, 'data-nav': it.id, 'aria-current': activeNav === it.id ? 'page' : null }, kids)
        : el('button', { type: 'button', class: 'tabbar__item', on: { click: function () { UOS.feature.search.open(); } } }, kids));
    });
  }

  let lookKey = '';
  function paintLook() {
    const l = S.settings().look;
    const key = JSON.stringify(l);
    if (key === lookKey) return;
    lookKey = key;
    ui.applyLook(l);
  }

  function updateNav(current, view) {
    const nav = view && view.nav;
    activeNav = nav || null;
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      const on = a.getAttribute('data-nav') === nav;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('.side-subject').forEach(function (a) {
      const on = current.view === 'subject' && a.getAttribute('href') === UOS.router.subjectHref(current.params.id);
      a.classList.toggle('is-active', on);
    });
  }

  const THEME_CYCLE = { auto: 'light', light: 'paper', paper: 'dark', dark: 'auto' };
  const THEME_LABEL = { auto: 'Tema automático', light: 'Tema claro', dark: 'Tema oscuro', paper: 'Tema papel' };
  const THEME_ICON = { auto: 'monitor', light: 'sun', dark: 'moon', paper: 'book' };

  function paintThemeButton() {
    const t = S.settings().theme;
    const icon = document.getElementById('themeIcon');
    const label = document.getElementById('themeLabel');
    if (icon) { U.clear(icon); icon.appendChild(I.get(THEME_ICON[t], 18)); }
    if (label) label.textContent = THEME_LABEL[t];
  }

  function bind() {
    const side = document.getElementById('sideAdd');
    if (side) side.addEventListener('click', function () { UOS.feature.subjects.openForm(); });
    const themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', function () {
      const next = THEME_CYCLE[S.settings().theme] || 'auto';
      S.updateSettings({ theme: next });
      ui.applyTheme(next);
      paintThemeButton();
    });
    const installBtn = document.getElementById('installBtn');
    if (installBtn) installBtn.addEventListener('click', install);

    // Soltar un archivo fuera de una zona de subida no debe abrirlo y sacarte de la app.
    const hasFiles = function (ev) { return ev.dataTransfer && Array.from(ev.dataTransfer.types || []).indexOf('Files') > -1; };
    window.addEventListener('dragover', function (ev) { if (hasFiles(ev)) ev.preventDefault(); });
    window.addEventListener('drop', function (ev) {
      if (!hasFiles(ev) || ev.defaultPrevented) return;
      ev.preventDefault();
      ui.toast('Para subir archivos, suéltalos en la pestaña Documentos de una asignatura.');
    });

    // Con la app abierta en dos sitios: al volver a este, se mira si el otro ha guardado algo.
    const check = function () { if (document.visibilityState === 'visible') S.checkTabs(); };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);

    // La fecha de "hoy" cambia a medianoche: al volver a la app se repinta.
    let lastDay = U.todayKey();
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && U.todayKey() !== lastDay) { lastDay = U.todayKey(); UOS.router.refresh(); }
    });
  }

  function banner(text, tone, withReload) {
    const box = document.getElementById('banners');
    if (!box) return;
    box.appendChild(el('div', { class: 'banner banner--' + (tone || 'info'), role: 'alert' }, [
      I.get('alert', 16), el('span', { text: text }),
      withReload ? ui.button('Recargar', { size: 'sm', onClick: function () { location.reload(); } }) : null
    ]));
  }

  /* ── Avisos de arranque ──────────────────────────────────── */

  function backupReminder() {
    const st = S.settings();
    if (!st.backupEveryDays || !S.counts().subjects) return;
    const days = st.lastBackupAt ? (Date.now() - st.lastBackupAt) / 86400000 : Infinity;
    if (days < st.backupEveryDays) return;
    ui.toast(st.lastBackupAt ? 'Hace ' + Math.floor(days) + ' días que no guardas una copia de tus datos' : 'Aún no has guardado ninguna copia de tus datos', {
      action: { label: 'Guardar copia', onClick: function () { UOS.feature.settings.saveCopy(); } }
    });
  }

  /** Si el HTML y el JS son de versiones distintas (caché a medias), se avisa. */
  function checkBuildMatch() {
    const build = document.documentElement.getAttribute('data-build');
    const missing = REQUIRED_IDS.filter(function (id) { return !document.getElementById(id); });
    if (build !== U.VERSION || missing.length) {
      banner('El navegador ha mezclado archivos de dos versiones (' + (build || '?') + ' / ' + U.VERSION + '). Recarga forzando: Ctrl+F5, o cierra la app y ábrela otra vez.', 'warning', true);
    }
  }

  /* ── PWA ─────────────────────────────────────────────────── */

  /* Chrome Android (≤157) dice «ya está instalada» en su menú si hay OTRA app
     instalada en alexlobar.github.io. beforeinstallprompt sí mira la carpeta:
     se guarda y se ofrece con un botón propio (PWA-Android-ya-instalada.md). */
  function listenInstall() {
    window.addEventListener('beforeinstallprompt', function (ev) {
      ev.preventDefault();
      installPrompt = ev;
      paintInstall();
    });
    window.addEventListener('appinstalled', function () {
      installPrompt = null;
      paintInstall();
      requestPersist();
      ui.toast('University OS instalada', { type: 'success' });
    });
  }

  function paintInstall() {
    const b = document.getElementById('installBtn');
    if (b) b.hidden = !installPrompt;
    UOS.router.refresh();
  }

  function install() {
    if (!installPrompt) return;
    const ev = installPrompt;
    installPrompt = null;              // cada aviso solo se puede usar una vez
    paintInstall();
    ev.prompt();
    if (ev.userChoice) ev.userChoice.catch(function () { /* cancelado */ });
  }

  function isStandalone() {
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }

  /** Solo con http(s): con file:// el manifest da error en la consola. */
  function linkManifest() {
    if (!/^https?:$/.test(location.protocol)) return;
    if (document.querySelector('link[rel="manifest"]')) return;
    document.head.appendChild(el('link', { rel: 'manifest', href: 'manifest.json' }));
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (!(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) return;
    // Cuando el service worker nuevo releva al viejo con la página abierta, se recarga una vez.
    if (navigator.serviceWorker.controller) {
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (reloading) return;
        reloading = true;
        location.reload();
      });
    }
    navigator.serviceWorker.register('sw.js').catch(function (err) { console.warn('Service worker no registrado', err); });
  }

  /** Se pide en cada arranque mientras no esté concedido: Chrome decide por uso e instalación. */
  function requestPersist() {
    if (!navigator.storage || !navigator.storage.persist) return;
    navigator.storage.persisted()
      .then(function (yes) { return yes || navigator.storage.persist(); })
      .catch(function () { /* sin permiso para preguntar */ });
  }

  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();

  return {
    canInstall: function () { return !!installPrompt; },
    install: install,
    isStandalone: isStandalone
  };
})();
