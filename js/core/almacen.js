/* ============================================================
   almacen.js — cuánto ocupan tus apps en el navegador, y aviso
   antes de que se llene.
   Todas las apps publicadas en alexlobar.github.io son del mismo
   «dominio» para el navegador y comparten DOS almacenes:
     · localStorage: unos 5 MB en total, que no se pueden ampliar.
     · IndexedDB: el grande, con una cuota de gigas.
   Este fichero mide cuánto usa cada app en cada uno, abre el
   desglose y avisa al 70 % y al 90 %. Es el mismo en todas las apps:
   se copia tal cual.
   Guía: Plantillas\Indicador-almacenamiento.md

   En index.html:  <script src="js/almacen.js" data-app="Catán"></script>
   En Ajustes:     un botón con el atributo data-almacen
   Sin data-app no avisa solo ni escucha botones: solo mide.
   ============================================================ */
(function (global) {
  'use strict';

  // ≈ 5 millones de caracteres por dominio (Chrome, Edge y Firefox; Safari, parecido)
  var LIMITE = 5 * 1024 * 1024;
  var AVISO = 0.7, MAL = 0.9;

  // qué app es cada clave de localStorage y cada base de IndexedDB (por cómo empieza su nombre)
  var APPS = [
    ['Mis cuentas', /^(presupuesto-|mis-cuentas\.)/, /^mis-cuentas/],
    ['Hábitos', /^habitTracker\./, /^habitos/],
    ['Japón Travel', /^japonTravel\./, /^japon/],
    ['Catán', /^catan-/, /^catan-/],
    ['Vida digital', /^vidaDigital\./, /^vida-?digital/i],
    ['University OS', /^universityOS\./, /^universityOS/],
    ['Ejército de Sombras', /^ejercito-sombras\./, /^ejercito-sombras/]
  ];
  var OTRAS = 'Otras (sin identificar)';
  // «Entendido» en una app vale para todas: la clave es común.
  var VISTO = 'almacen.visto';
  var DIA = 86400000;

  function appDe(clave, col) {
    for (var i = 0; i < APPS.length; i++) if (APPS[i][col || 1].test(clave)) return APPS[i][0];
    return OTRAS;
  }
  function nivelDe(pct) { return pct >= MAL ? 'mal' : pct >= AVISO ? 'aviso' : 'bien'; }

  /** Lo que ocupa localStorage en todo el dominio, por app.
      esta: el nombre de la app que pregunta (como en APPS). */
  function informe(esta) {
    var por = {}, total = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i), n = k.length + (localStorage.getItem(k) || '').length;
        total += n;
        if (k === VISTO) continue;
        var a = appDe(k);
        por[a] = (por[a] || 0) + n;
      }
    } catch (e) { /* sin acceso al almacenamiento */ }
    var apps = Object.keys(por).map(function (a) { return { nombre: a, chars: por[a], esta: a === esta }; })
      .sort(function (x, y) { return y.chars - x.chars; });
    var pct = total / LIMITE;
    return {
      total: total, propio: por[esta] || 0, otras: total - (por[esta] || 0), libre: Math.max(0, LIMITE - total),
      limite: LIMITE, pct: pct, apps: apps, nivel: nivelDe(pct)
    };
  }

  /* ── IndexedDB por app ────────────────────────────────────
     El navegador solo da el total del dominio. Para repartirlo se leen
     las bases que YA existen (nunca se crea ninguna) y se suma lo que
     ocupa cada registro. Es aproximado: el navegador guarda además
     índices y copias a medias. Solo lee. ─────────────────── */

  function peso(v, hondo) {
    if (v === null || v === undefined) return 1;
    if (typeof v === 'string') return v.length;
    if (typeof v !== 'object') return 8;
    if (global.Blob && v instanceof Blob) return v.size;
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return v.byteLength;
    if (hondo > 40) return 0;
    var n = 0;
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) n += peso(v[i], hondo + 1); return n; }
    Object.keys(v).forEach(function (k) { n += k.length + peso(v[k], hondo + 1); });
    return n;
  }

  function medirBase(nombre) {
    return new Promise(function (listo) {
      var r;
      try { r = indexedDB.open(nombre); } catch (e) { listo(null); return; }
      // si acaba de desaparecer, abrirla la crearía vacía: se anula
      r.onupgradeneeded = function () { try { r.transaction.abort(); } catch (e) { /* ya cerrada */ } };
      r.onerror = function (e) { if (e.preventDefault) e.preventDefault(); listo(null); };
      r.onsuccess = function () {
        var db = r.result, n = 0;
        db.onversionchange = function () { db.close(); };      // no estorbar a la app si se actualiza
        var fin = function (v) { try { db.close(); } catch (e) { /* ya cerrada */ } listo(v); };
        var tablas = [].slice.call(db.objectStoreNames);
        if (!tablas.length) { fin(0); return; }
        try {
          var tx = db.transaction(tablas, 'readonly');
          tx.oncomplete = function () { fin(n); };
          tx.onabort = tx.onerror = function () { fin(null); };
          tablas.forEach(function (t) {
            tx.objectStore(t).openCursor().onsuccess = function (e) {
              var c = e.target.result;
              if (!c) return;
              n += peso(c.key, 0) + peso(c.value, 0);
              c.continue();
            };
          });
        } catch (e) { fin(null); }
      };
    });
  }

  /** IndexedDB por app: [{ nombre, bytes }] de más a menos, o null si el navegador no deja saberlo. */
  function grandes() {
    if (!global.indexedDB || !indexedDB.databases) return Promise.resolve(null);
    return conTope(indexedDB.databases().then(function (l) {
      return Promise.all(l.map(function (b) { return medirBase(b.name).then(function (n) { return [appDe(b.name, 2), n]; }); }));
    }).then(function (l) {
      var por = {};
      l.forEach(function (x) { if (x[1] !== null) por[x[0]] = (por[x[0]] || 0) + x[1]; });
      return Object.keys(por).map(function (a) { return { nombre: a, bytes: por[a] }; })
        .sort(function (x, y) { return y.bytes - x.bytes; });
    }), 8000);
  }

  /** El almacén grande entero (IndexedDB y la caché de las apps): {usage, quota} en bytes, o null. */
  function estimar() {
    if (!(navigator.storage && navigator.storage.estimate)) return Promise.resolve(null);
    return conTope(navigator.storage.estimate());
  }
  /** ¿El navegador se compromete a no borrar los datos aunque falte espacio? true / false / null (no se sabe). */
  function persistente() {
    if (!(navigator.storage && navigator.storage.persisted)) return Promise.resolve(null);
    return conTope(navigator.storage.persisted());
  }
  // si el navegador no contesta a tiempo (pasa abierta como fichero), se da por no sabido
  function conTope(promesa, ms) {
    return Promise.race([promesa.catch(function () { return null; }), new Promise(function (r) { setTimeout(function () { r(null); }, ms || 3000); })]);
  }
  /** Pedírselo. Chrome lo concede solo si la app está instalada o se usa a menudo; Firefox pregunta. */
  function pedirPersistencia() {
    if (!(navigator.storage && navigator.storage.persist)) return Promise.resolve(null);
    return navigator.storage.persist().catch(function () { return null; });
  }

  /** 1234567 caracteres o bytes → «1,2 MB» */
  function tamano(n) {
    if (n >= 1024 * 1024 * 1024) return (n / 1073741824).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' GB';
    if (n >= 1024 * 1024) return (n / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' MB';
    return Math.max(n ? 1 : 0, Math.round(n / 1024)).toLocaleString('es-ES') + ' KB';
  }
  /** 0.0432 → «4,3 %»; muy poco → «< 0,1 %» */
  function porciento(p) {
    if (p > 0 && p < 0.001) return '< 0,1 %';
    return (p * 100).toLocaleString('es-ES', { maximumFractionDigits: p < 0.1 ? 1 : 0 }) + ' %';
  }

  /* ── Ventana y aviso ──────────────────────────────────────
     Los estilos van puestos a cada elemento y no en una hoja: así el
     fichero vale en todas las apps, también en las que no dejan añadir
     hojas de estilo. Los colores salen de la propia app. ───── */

  var COLOR = { bien: '#22a06b', aviso: '#e59f00', mal: '#e5484d' };

  function crear(tipo, estilo, texto, hijos) {
    var n = document.createElement(tipo);
    Object.keys(estilo || {}).forEach(function (k) { n.style[k] = estilo[k]; });
    if (texto) n.textContent = texto;
    (hijos || []).forEach(function (h) { if (h) n.appendChild(h); });
    return n;
  }

  /** Fondo y letra de la app, para que la ventana no desentone en claro ni en oscuro. */
  function colores() {
    var nodos = [document.body, document.documentElement];
    for (var i = 0; i < nodos.length; i++) {
      var f = getComputedStyle(nodos[i]).backgroundColor;
      if (f && f !== 'transparent' && !/^rgba\(.*, 0\)$/.test(f)) return { fondo: f, letra: getComputedStyle(document.body).color };
    }
    return { fondo: '#ffffff', letra: '#1b1f24' };
  }

  function boton(texto, relleno, alPulsar) {
    var b = crear('button', {
      font: 'inherit', fontWeight: '700', fontSize: '15px', minHeight: '44px', padding: '0 16px', margin: '0', width: 'auto',
      borderRadius: '12px', border: '1px solid currentColor', cursor: 'pointer',
      background: 'transparent', color: 'inherit', opacity: relleno ? '1' : '.8'
    }, texto);
    b.type = 'button';
    b.addEventListener('click', alPulsar);
    return b;
  }

  function barra(pct, nivel) {
    return crear('div', { height: '10px', borderRadius: '99px', background: 'rgba(128,128,128,.3)', overflow: 'hidden', margin: '8px 0' }, '', [
      crear('div', { height: '100%', width: Math.max(pct ? 1 : 0, Math.min(100, pct * 100)) + '%', background: COLOR[nivel] })
    ]);
  }

  function lista(filas) {
    return crear('div', { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: '6px 14px', margin: '10px 0 0', fontVariantNumeric: 'tabular-nums' }, '',
      filas.reduce(function (l, f) {
        var peso = f.esta ? '700' : '400';
        return l.concat([
          crear('span', { fontWeight: peso, overflowWrap: 'anywhere' }, f.nombre + (f.esta ? ' (esta)' : '')),
          crear('span', { fontWeight: peso, textAlign: 'right' }, f.tam),
          crear('span', { fontWeight: peso, textAlign: 'right', opacity: '.75' }, f.pct)
        ]);
      }, []));
  }

  var abierta = null;

  /** La ventana con el desglose de los dos almacenes. */
  function ver(esta) {
    if (abierta) return;
    var c = colores(), r = informe(esta);
    var titulo = function (t) { return crear('h3', { font: 'inherit', fontWeight: '800', fontSize: '17px', margin: '18px 0 4px', padding: '0', color: 'inherit' }, t); };
    var nota = function (t) { return crear('p', { margin: '4px 0 0', fontSize: '14px', lineHeight: '1.45', opacity: '.8', color: 'inherit' }, t); };
    var grande = crear('div', {}, '', [nota('Midiendo…')]);
    var d = crear('dialog', {
      width: 'min(480px, calc(100vw - 24px))', maxWidth: 'none', maxHeight: 'calc(100dvh - 40px)', overflow: 'auto', margin: 'auto', padding: '20px',
      boxSizing: 'border-box', border: '1px solid rgba(128,128,128,.4)', borderRadius: '18px', textAlign: 'left',
      background: c.fondo, color: c.letra, fontSize: '16px', lineHeight: '1.4'
    }, '', [
      crear('h2', { font: 'inherit', fontWeight: '800', fontSize: '20px', margin: '0', padding: '0', color: 'inherit' }, '🗄 Espacio de tus apps'),
      titulo('Almacén pequeño (localStorage)'),
      nota('Lo comparten todas tus apps: ' + tamano(r.limite) + ' en total. Usado ' + tamano(r.total) + ' (' + porciento(r.pct) + '), libre ' + tamano(r.libre) + '.'),
      barra(r.pct, r.nivel),
      r.nivel === 'bien' ? null : nota('Se está llenando: cuando no quepa, lo nuevo no se guardará. Haz una copia y limpia la app que más ocupa.'),
      lista(r.apps.map(function (a) { return { nombre: a.nombre, esta: a.esta, tam: tamano(a.chars), pct: porciento(a.chars / LIMITE) }; })),
      titulo('Almacén grande (IndexedDB)'),
      grande,
      crear('div', { display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }, '', [boton('Cerrar', true, function () { d.close(); })])
    ]);
    d.setAttribute('aria-label', 'Espacio de tus apps');
    d.addEventListener('close', function () { d.remove(); abierta = null; });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    abierta = d;
    document.body.appendChild(d);
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');

    Promise.all([estimar(), grandes()]).then(function (x) {
      var e = x[0], g = x[1];
      grande.textContent = '';
      if (e && e.quota) {
        var p = (e.usage || 0) / e.quota;
        grande.appendChild(nota('Usado ' + tamano(e.usage || 0) + ' de ' + tamano(e.quota) + ' (' + porciento(p) + '), contando los programas guardados para abrir sin conexión.'));
        grande.appendChild(barra(p, nivelDe(p)));
      } else grande.appendChild(nota('El navegador no dice cuánto cabe.'));
      if (!g) grande.appendChild(nota('Este navegador no deja saber cuánto ocupa cada app.'));
      else if (!g.length) grande.appendChild(nota('Ninguna app guarda datos aquí todavía en este navegador.'));
      else {
        grande.appendChild(lista(g.map(function (a) {
          return { nombre: a.nombre, esta: a.nombre === esta, tam: tamano(a.bytes), pct: e && e.quota ? porciento(a.bytes / e.quota) : '' };
        })));
        grande.appendChild(nota('Lo de cada app es aproximado y no incluye el programa.'));
      }
    });
  }

  /** ¿Toca avisar? «Entendido» lo calla 7 días (1 si está casi lleno), salvo que haya empeorado. */
  function callado(nivel) {
    try {
      var v = (localStorage.getItem(VISTO) || '').split('|');
      if (nivel === 'mal' && v[1] !== 'mal') return false;
      return Date.now() - Number(v[0] || 0) < (nivel === 'mal' ? 1 : 7) * DIA;
    } catch (e) { return false; }
  }

  /** Aviso flotante si alguno de los dos almacenes pasa del 70 %. */
  function avisar(esta) {
    return estimar().then(function (e) {
      var r = informe(esta), pg = e && e.quota ? (e.usage || 0) / e.quota : 0;
      var chico = r.pct >= AVISO, pct = chico ? r.pct : pg, nivel = nivelDe(pct);
      if (nivel === 'bien' || callado(nivel) || document.getElementById('almacen-aviso')) return false;
      var c = colores(), mayor = r.apps[0];
      var caja = crear('div', {
        position: 'fixed', zIndex: '2147483000', left: '12px', right: '12px', bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))',
        maxWidth: '460px', margin: '0 auto', padding: '14px 16px', boxSizing: 'border-box', borderRadius: '16px', textAlign: 'left',
        background: c.fondo, color: c.letra, border: '2px solid ' + COLOR[nivel], boxShadow: '0 8px 30px rgba(0,0,0,.45)', fontSize: '15px', lineHeight: '1.4'
      }, '', [
        crear('strong', { display: 'block', fontSize: '16px' }, '🗄 ' + (chico ? 'El espacio de tus apps está al ' : 'El almacén grande está al ') + porciento(pct)),
        crear('span', {}, (nivel === 'mal' ? 'Casi lleno: lo próximo que apuntes puede no guardarse. Haz una copia ya.' : 'Cuando se llene, lo nuevo no se guardará.') +
          (chico && mayor ? ' La que más ocupa: ' + mayor.nombre + ' (' + tamano(mayor.chars) + ').' : '')),
        crear('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }, '', [
          boton('Ver detalle', true, function () { quitar(); ver(esta); }),
          boton('Entendido', false, function () {
            quitar();
            try { localStorage.setItem(VISTO, Date.now() + '|' + nivel); } catch (err) { /* lleno: volverá a salir */ }
          })
        ])
      ]);
      function quitar() { caja.remove(); }
      caja.id = 'almacen-aviso';
      caja.setAttribute('role', 'status');
      document.body.appendChild(caja);
      return true;
    });
  }

  global.Almacen = {
    LIMITE: LIMITE, APPS: APPS, appDe: appDe, informe: informe, grandes: grandes,
    estimar: estimar, persistente: persistente, pedirPersistencia: pedirPersistencia, tamano: tamano, porciento: porciento,
    ver: ver, avisar: avisar
  };

  var esta = document.currentScript && document.currentScript.getAttribute('data-app');
  if (esta) {
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-almacen]')) ver(esta);
    });
    // un rato después de abrir, para no estorbar al arranque
    global.addEventListener('load', function () { setTimeout(function () { avisar(esta); }, 1500); });
  }
})(window);
