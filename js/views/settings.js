/* University OS — ajustes, con apartados plegables, resumen de lo elegido y
   chincheta para fijar (receta Plantillas/Ajustes-plegados.md). Incluye copias
   de seguridad (receta de compartir .txt en móvil / descargar .json en PC),
   almacenamiento, versión e instalación. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, ui = UOS.ui, el = U.el;

  const open = new Set();                 // apartados abiertos (solo mientras la app está abierta)
  const isTouch = function () { return window.matchMedia && matchMedia('(pointer: coarse)').matches; };

  /* ── Copias de seguridad ─────────────────────────────────── */

  function markBackup() {
    S.updateSettings({ lastBackupAt: Date.now() });
    ui.toast('Copia guardada', { type: 'success' });
  }

  /**
   * Receta probada en las otras apps: en móvil se comparte un .txt (Chrome
   * Android rechaza .json) llamando a share() directamente en el toque, sin
   * await antes; solo con { files }. En el PC se descarga un .json.
   */
  function saveCopy() {
    const text = JSON.stringify(S.exportData(), null, 2);
    const base = 'university-os-' + U.todayKey();
    const download = function () {
      ui.downloadBlob(new Blob([text], { type: 'application/json' }), base + '.json');
      markBackup();
    };
    if (isTouch() && navigator.canShare && navigator.share) {
      const file = new File([text], base + '.txt', { type: 'text/plain' });
      if (navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file] }).then(markBackup, function (err) {
          if (err && err.name === 'AbortError') return;      // cancelado: sin aviso
          download();
        });
        return;
      }
    }
    download();
  }

  /* Copia completa: un .zip con la copia de datos y el contenido de los
     documentos, en carpetas legibles por asignatura (se puede abrir sin la app). */
  const ZIP_JSON = 'university-os.json';
  let building = false;

  /** Nombre de archivo válido en Windows, macOS y Android. */
  function safeName(name, fallback) {
    let n = String(name || '').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_').replace(/[. ]+$/, '').trim();
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;
    if (n.length > 120) { const ext = U.fileExt(n); n = n.slice(0, 110 - ext.length).trim() + (ext ? '.' + ext : ''); }
    return n || fallback;
  }

  /** Lo que ocupan los documentos que sí tienen su archivo en este dispositivo. */
  function storedBytes() {
    return S.documents().reduce(function (n, d) { return n + (S.hasFile(d.fileId) ? d.size || 0 : 0); }, 0);
  }

  async function saveFullCopy() {
    if (building) return;
    const docs = S.documents().filter(function (d) { return S.hasFile(d.fileId); });
    building = true;
    UOS.router.refresh();
    ui.toast('Preparando la copia completa' + (docs.length ? ' (' + U.plural(docs.length, 'documento', 'documentos') + ', ' + U.fmtBytes(storedBytes()) + ')' : '') + '…');
    try {
      const data = S.exportData();
      data.files = {};
      const used = new Set();
      const entries = [];
      for (const d of docs) {
        const blob = await S.getFile(d.fileId);
        if (!blob) continue;
        const s = S.subject(d.subjectId);
        const dir = 'documentos/' + safeName(s ? s.name : '', 'Sin asignatura') + '/';
        let base = safeName(d.name, 'documento'), path = dir + base, k = 2;
        while (used.has(path.toLowerCase())) {
          const ext = U.fileExt(base);
          path = dir + (ext ? base.slice(0, -(ext.length + 1)) : base) + ' (' + k++ + ')' + (ext ? '.' + ext : '');
        }
        used.add(path.toLowerCase());
        data.files[d.fileId] = path;
        entries.push({ name: path, data: blob });
      }
      const missing = S.documents().length - entries.length;
      entries.unshift(
        { name: ZIP_JSON, data: JSON.stringify(data, null, 2) },
        { name: 'LEEME.txt', data: [
          'Copia completa de University OS (' + U.fmtStamp(Date.now()) + ')',
          '',
          '- ' + ZIP_JSON + ': asignaturas, temas, apuntes, evaluaciones, sesiones de estudio, eventos y ajustes.',
          '- documentos/: el contenido de ' + U.plural(entries.length, 'documento', 'documentos') + ', en una carpeta por asignatura.',
          missing ? '- ' + U.plural(missing, 'documento no estaba', 'documentos no estaban') + ' en este dispositivo y solo va su nombre en la lista.' : '',
          '',
          'Para recuperarla: University OS > Ajustes > Copias de seguridad > Importar copia, y elige este .zip tal cual.',
          'Contiene tus datos personales: guárdala en un sitio privado.'
        ].filter(function (l, i, a) { return l || a[i - 1]; }).join('\r\n') }
      );
      const zip = await UOS.zip.build(entries);
      ui.downloadBlob(zip, 'university-os-completa-' + U.todayKey() + '.zip');
      markBackup();
    } catch (err) {
      ui.toast(err && err.message ? err.message : 'No se ha podido crear la copia completa.', { type: 'error' });
    } finally {
      building = false;
      UOS.router.refresh();
    }
  }

  /** Lee un .zip de copia completa: la copia de datos y dónde está cada documento. */
  async function readZip(file) {
    const entries = await UOS.zip.read(file);
    // Si se descomprimió y se volvió a comprimir, puede venir dentro de una carpeta.
    const json = entries.find(function (e) { return e.name === ZIP_JSON || e.name.endsWith('/' + ZIP_JSON); });
    if (!json) throw new Error('Este .zip no es una copia completa de University OS.');
    const prefix = json.name.slice(0, json.name.length - ZIP_JSON.length);
    const parsed = S.parseBackup(await (await json.blob()).text());
    const byName = new Map(entries.map(function (e) { return [e.name, e]; }));
    parsed.zipFiles = [];
    parsed.state.documents.forEach(function (d) {
      const e = parsed.files[d.fileId] && byName.get(prefix + parsed.files[d.fileId]);
      if (e) parsed.zipFiles.push({ fileId: d.fileId, mime: d.mime, entry: e });
    });
    return parsed;
  }

  async function importCopy() {
    const files = await ui.pickFiles({ multiple: false, accept: '.json,.txt,.zip,application/json,text/plain,application/zip' });
    if (!files.length) return;
    const file = files[0];
    const isZip = /\.zip$/i.test(file.name) || /zip/.test(file.type);
    let parsed;
    try { parsed = isZip ? await readZip(file) : S.parseBackup(await file.text()); } catch (err) { ui.toast(err.message, { type: 'error' }); return; }
    const c = parsed.counts;
    const now = S.counts();
    const inZip = isZip ? parsed.zipFiles.length : 0;
    const when = parsed.exportedAt && !isNaN(Date.parse(parsed.exportedAt)) ? U.fmtStamp(Date.parse(parsed.exportedAt)) : '';
    const ok = await ui.confirm({
      title: 'Importar copia',
      message: 'Se reemplazarán todos los datos de este dispositivo por los de la copia' + (when ? ' (' + when + ')' : '') + ':',
      details: [
        U.plural(c.subjects, 'asignatura', 'asignaturas'), U.plural(c.units, 'tema', 'temas'),
        U.plural(c.documents, 'documento', 'documentos') + (isZip
          ? (inZip === c.documents ? ' (con su contenido)' : ' (' + inZip + ' con su contenido)')
          : ' (la lista; el contenido solo si ya está en este dispositivo)'),
        U.plural(c.notes, 'apunte', 'apuntes'), U.plural(c.assessments, 'evaluación', 'evaluaciones'),
        c.sessions ? U.plural(c.sessions, 'sesión de estudio', 'sesiones de estudio') : '',
        c.events ? U.plural(c.events, 'evento del calendario', 'eventos del calendario') : ''
      ].filter(Boolean),
      note: now.subjects ? 'Ahora tienes ' + U.plural(now.subjects, 'asignatura', 'asignaturas') + ' en este dispositivo: si no tienes copia de ellas, guárdala antes.' : '',
      confirmLabel: 'Reemplazar mis datos', danger: true
    });
    if (!ok) return;
    if (!(await S.importData(parsed))) return;
    ui.applyTheme(S.settings().theme);
    let restored = 0, failed = 0;
    if (inZip) {
      ui.toast('Restaurando ' + U.plural(inZip, 'documento', 'documentos') + '…');
      for (const z of parsed.zipFiles) {
        try {
          const raw = await z.entry.blob();
          restored += await S.putFiles([{ fileId: z.fileId, blob: new Blob([raw], { type: z.mime || '' }) }]);
        } catch (err) { failed++; }
      }
    }
    const missing = S.documents().filter(function (d) { return !S.hasFile(d.fileId); }).length;
    ui.toast('Copia importada' + (restored ? ' con ' + U.plural(restored, 'documento', 'documentos') : '') +
      (missing ? '. ' + U.plural(missing, 'documento necesita', 'documentos necesitan') + ' volver a subir su archivo' + (failed ? ' (' + failed + ' no se pudieron leer del .zip)' : '') + '.' : ''),
      { type: missing ? null : 'success', duration: missing ? 8000 : 0 });
  }

  function lastBackupText(st) {
    if (!st.lastBackupAt) return 'Nunca has guardado una copia';
    return 'Última copia ' + U.relTime(st.lastBackupAt);
  }

  /* ── Borrar todo ─────────────────────────────────────────── */

  function wipe() {
    const form = ui.form([{ name: 'word', label: 'Escribe BORRAR para confirmar', placeholder: 'BORRAR', autofocus: true,
      validate: function (v) { return v === 'BORRAR' ? '' : 'Escribe BORRAR en mayúsculas.'; } }], {}, { onSubmit: function () { go().then(function (ok) { if (ok) m.close(true); }); } });
    async function go() {
      if (!form.validate()) return false;
      if (await S.wipeAll()) {
        ui.applyTheme('auto');
        UOS.router.go('');
        ui.toast('Se han borrado todos los datos de este dispositivo', { type: 'success' });
        return true;
      }
      return false;
    }
    const c = S.counts();
    const m = ui.modal({
      title: 'Borrar todos los datos', size: 'sm',
      body: el('div', { class: 'stack' }, [
        el('p', { text: 'Se borrarán ' + U.plural(c.subjects, 'asignatura', 'asignaturas') + ', ' + U.plural(c.documents, 'documento', 'documentos') +
          ' (' + U.fmtBytes(c.bytes) + '), apuntes, evaluaciones y ajustes de este navegador. No se puede deshacer.' }),
        form.node
      ]),
      actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Borrar todo', kind: 'danger', primary: true, onClick: go }]
    });
  }

  /* ── Información asíncrona: espacio, protección, versión ─── */

  function fillStorage(box) {
    const usage = box.querySelector('[data-k="usage"]');
    const persist = box.querySelector('[data-k="persist"]');
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (e) {
        if (!usage.isConnected) return;
        usage.textContent = 'Espacio usado en este sitio: ' + U.fmtBytes(e.usage || 0) + (e.quota ? ' de ' + U.fmtBytes(e.quota) + ' disponibles' : '');
        usage.title = 'Incluye la copia offline de la app y, si las hay, otras apps del mismo dominio.';
      }).catch(function () { usage.textContent = ''; });
    } else usage.textContent = '';
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (yes) {
        if (!persist.isConnected) return;
        U.clear(persist);
        persist.dataset.state = yes ? 'ok' : 'risk';
        persist.appendChild(I.get(yes ? 'shield' : 'alert', 14));
        persist.appendChild(el('span', { text: yes ? 'Protegidos: el navegador no los borrará aunque le falte espacio'
          : 'Sin proteger: el navegador podría borrarlos si le falta espacio. Instalar la app y usarla a menudo suele bastar.' }));
        persist.hidden = false;
      }).catch(function () { persist.hidden = true; });
    }
  }

  function fillVersion(box) {
    const line = box.querySelector('[data-k="cache"]');
    const hint = box.querySelector('[data-k="hint"]');
    const plain = 'v' + U.VERSION + ' · ' + U.BUILD_DATE.split('-').reverse().join('/');
    if (location.protocol === 'file:' || !window.caches) {
      line.textContent = plain;
      line.title = 'Abierta como archivo: sin copia offline';
      return;
    }
    const expected = U.CACHE_PREFIX + U.VERSION;
    caches.keys().then(function (keys) {
      if (!line.isConnected) return;
      const mine = keys.filter(function (k) { return k.indexOf(U.CACHE_PREFIX) === 0; });
      line.textContent = plain;
      if (!mine.length) { hint.textContent = 'Todavía no se ha guardado la copia offline de la app.'; hint.hidden = false; return; }
      if (mine.indexOf(expected) < 0) {
        line.textContent = 'v' + mine[mine.length - 1].slice(U.CACHE_PREFIX.length) + ' (offline)';
        line.dataset.state = 'stale';
        hint.textContent = 'La copia offline no coincide con la v' + U.VERSION + '. Cierra la app del todo y ábrela otra vez.';
        hint.hidden = false;
      } else line.dataset.state = 'ok';
    }).catch(function () { line.textContent = plain; });
  }

  async function checkOrphans(btn, out) {
    btn.disabled = true;
    out.textContent = 'Buscando…';
    const r = await S.orphanFiles();
    btn.disabled = false;
    if (!r.ids.length) { out.textContent = 'No hay archivos sin usar.'; return; }
    U.clear(out);
    out.appendChild(el('span', { text: U.plural(r.ids.length, 'archivo', 'archivos') + ' sin documento (' + U.fmtBytes(r.bytes) + '). ' }));
    out.appendChild(ui.button('Liberar espacio', { size: 'sm', kind: 'danger-ghost', onClick: async function () {
      if (await S.purgeFiles(r.ids)) { out.textContent = 'Espacio liberado: ' + U.fmtBytes(r.bytes) + '.'; }
    } }));
  }

  /* ── Apartados ───────────────────────────────────────────── */

  function themeName(t) { return t === 'light' ? 'Claro' : t === 'dark' ? 'Oscuro' : 'Automático'; }

  const FOLDS = [
    {
      id: 'perfil', title: 'Perfil', icon: 'user', tone: 'indigo',
      summary: function (st) { return [st.name || 'Sin nombre', st.academicYear ? 'Curso ' + st.academicYear : ''].filter(Boolean).join(' · '); },
      body: function (st) {
        const name = el('input', { class: 'input', value: st.name, maxlength: 60, placeholder: 'Para el saludo del inicio', 'data-focus-key': 'set-name', autocomplete: 'given-name' });
        name.addEventListener('change', function () { S.updateSettings({ name: name.value }); });
        const year = el('input', { class: 'input', value: st.academicYear, maxlength: 20, placeholder: 'Ej. 2026-27', 'data-focus-key': 'set-year' });
        year.addEventListener('change', function () { S.updateSettings({ academicYear: year.value }); });
        return el('div', { class: 'form' }, [
          el('label', { class: 'field field--half' }, [el('span', { class: 'field__label', text: 'Tu nombre' }), name]),
          el('label', { class: 'field field--half' }, [el('span', { class: 'field__label', text: 'Curso académico' }), year])
        ]);
      }
    },
    {
      id: 'apariencia', title: 'Apariencia', icon: 'sun', tone: 'amber',
      summary: function (st) { return 'Tema ' + themeName(st.theme).toLowerCase() + (st.theme === 'auto' ? ' (ahora ' + (ui.resolvedTheme('auto') === 'dark' ? 'oscuro' : 'claro') + ')' : ''); },
      body: function (st) {
        return el('div', { class: 'theme-picker', role: 'radiogroup', 'aria-label': 'Tema' }, [['auto', 'monitor'], ['light', 'sun'], ['dark', 'moon']].map(function (x) {
          const on = st.theme === x[0];
          return el('button', {
            type: 'button', role: 'radio', 'aria-checked': String(on), class: 'theme-picker__btn' + (on ? ' is-on' : ''), 'data-focus-key': 'theme-' + x[0],
            on: { click: function () { S.updateSettings({ theme: x[0] }); ui.applyTheme(x[0]); } }
          }, [el('span', { class: 'theme-picker__swatch theme-picker__swatch--' + x[0] }), I.get(x[1], 16), el('span', { text: themeName(x[0]) })]);
        }));
      }
    },
    {
      id: 'copias', title: 'Copias de seguridad', icon: 'refresh', tone: 'green',
      summary: function (st) { return lastBackupText(st) + (st.backupEveryDays ? ' · recordatorio cada ' + st.backupEveryDays + ' días' : ' · sin recordatorio'); },
      body: function (st) {
        const every = el('select', { class: 'input select', 'aria-label': 'Recordatorio', 'data-focus-key': 'set-every' }, [[0, 'Nunca'], [7, 'Cada 7 días'], [14, 'Cada 14 días'], [30, 'Cada 30 días']].map(function (x) {
          return el('option', { value: String(x[0]), text: x[1] });
        }));
        every.value = String(st.backupEveryDays);
        every.addEventListener('change', function () { S.updateSettings({ backupEveryDays: Number(every.value) }); });
        return el('div', { class: 'stack' }, [
          el('p', { class: 'muted', text: 'Tus datos solo existen en este navegador: el PC y el móvil no se sincronizan. La copia guarda asignaturas, temas, apuntes, evaluaciones, sesiones de estudio, eventos y ajustes, y la lista de documentos (sin su contenido: es ligera y se puede hacer a menudo).' }),
          el('div', { class: 'btn-row' }, [
            ui.button(isTouch() ? 'Compartir copia' : 'Descargar copia', { kind: 'primary', icon: isTouch() ? 'upload' : 'download', onClick: saveCopy }),
            ui.button('Importar copia', { icon: 'upload', onClick: importCopy })
          ]),
          el('div', { class: 'full-copy' }, [
            el('div', null, [
              el('p', { class: 'full-copy__title', text: 'Copia completa (.zip)' }),
              el('p', { class: 'small muted', text: S.counts().documents
                ? 'Lo mismo y además el contenido de los documentos, en una carpeta por asignatura. Ahora ocuparía unos ' + U.fmtBytes(storedBytes()) + '. Para cambiar de dispositivo o guardar todo de vez en cuando.'
                : 'Lo mismo y además el contenido de los documentos, en una carpeta por asignatura. Aún no hay documentos.' })
            ]),
            ui.button(building ? 'Preparando…' : 'Descargar .zip', { icon: 'download', disabled: building, onClick: saveFullCopy })
          ]),
          el('label', { class: 'field field--inline' }, [el('span', { class: 'field__label', text: 'Recordarme guardar una copia' }), every]),
          el('p', { class: 'small muted', text: lastBackupText(st) + (st.lastBackupAt ? ' (' + U.fmtStamp(st.lastBackupAt) + ')' : '') + '.' })
        ]);
      }
    },
    {
      id: 'espacio', title: 'Almacenamiento', icon: 'database', tone: 'cyan',
      summary: function () {
        const c = S.counts();
        return U.plural(c.documents, 'documento', 'documentos') + ' · ' + U.fmtBytes(c.bytes) + (S.canSave() ? '' : ' · sin guardado');
      },
      body: function () {
        const c = S.counts();
        const orphanOut = el('span', { class: 'small muted' });
        const orphanBtn = ui.button('Buscar archivos sin usar', { size: 'sm', icon: 'search', onClick: function () { checkOrphans(orphanBtn, orphanOut); } });
        const box = el('div', { class: 'stack' }, [
          el('div', { class: 'mini-stats mini-stats--5' }, [
            ['subjects', 'asignaturas'], ['units', 'temas'], ['documents', 'documentos'], ['notes', 'apuntes'], ['assessments', 'evaluaciones']
          ].map(function (x) { return el('div', { class: 'mini-stat' }, [el('strong', { text: String(c[x[0]]) }), el('span', { text: x[1] })]); })),
          el('p', { class: 'small', text: 'Documentos: ' + U.fmtBytes(c.bytes) + '. Se guardan en IndexedDB, dentro del navegador, sin el límite de 5 MB de las otras apps.' }),
          el('p', { class: 'small muted', 'data-k': 'usage', text: 'Calculando espacio…' }),
          el('p', { class: 'persist small', 'data-k': 'persist', hidden: true }),
          S.canSave() ? el('div', { class: 'btn-row' }, [orphanBtn, orphanOut]) : el('p', { class: 'persist small', 'data-state': 'risk', text: 'Este navegador no permite guardar datos (¿navegación privada?): lo que hagas se perderá al cerrar.' })
        ]);
        setTimeout(function () { fillStorage(box); }, 0);
        return box;
      }
    },
    {
      id: 'instalar', title: 'Instalar la app', icon: 'phone', tone: 'violet',
      summary: function () { return UOS.app.isStandalone() ? 'Instalada' : UOS.app.canInstall() ? 'Disponible para instalar' : 'Desde el menú del navegador'; },
      body: function () {
        if (UOS.app.isStandalone()) return el('p', { class: 'muted', text: 'Estás usando la app instalada. Funciona sin conexión.' });
        return el('div', { class: 'stack' }, [
          el('p', { class: 'muted', text: 'Instalada se abre como una app, funciona sin conexión y el navegador protege mejor tus datos.' }),
          UOS.app.canInstall()
            ? ui.button('Instalar University OS', { kind: 'primary', icon: 'download', onClick: function () { UOS.app.install(); } })
            : el('p', { class: 'small muted', text: 'Si no aparece el botón, usa el menú del navegador: «Instalar app» o «Añadir a pantalla de inicio». En iPhone: Compartir → «Añadir a pantalla de inicio».' })
        ]);
      }
    },
    {
      id: 'acerca', title: 'Privacidad y versión', icon: 'shield', tone: 'slate',
      summary: function () { return 'v' + U.VERSION + ' · todo se queda en tu dispositivo'; },
      body: function () {
        const box = el('div', { class: 'stack' }, [
          el('p', { class: 'muted', text: 'University OS no tiene servidor, cuentas ni analítica: tus datos y documentos no salen de este navegador. Ningún indicador se inventa: el progreso y las medias salen solo de lo que registras.' }),
          el('div', { class: 'version-row' }, [el('span', { text: 'Versión' }), el('span', { class: 'version-row__val', 'data-k': 'cache', text: 'Comprobando…' })]),
          el('p', { class: 'small persist', 'data-k': 'hint', 'data-state': 'risk', hidden: true })
        ]);
        setTimeout(function () { fillVersion(box); }, 0);
        return box;
      }
    },
    {
      id: 'peligro', title: 'Zona peligrosa', icon: 'alert', tone: 'red',
      summary: function () { return 'Borrar todos los datos de este dispositivo'; },
      body: function () {
        return el('div', { class: 'stack' }, [
          el('p', { class: 'muted', text: 'Borra asignaturas, documentos, apuntes, evaluaciones y ajustes de este navegador. Guarda antes una copia.' }),
          el('div', null, ui.button('Borrar todos los datos…', { kind: 'danger', icon: 'trash', onClick: wipe }))
        ]);
      }
    }
  ];

  function togglePin(id) {
    const pins = S.settings().pinnedFolds.slice();
    const i = pins.indexOf(id);
    if (i > -1) { pins.splice(i, 1); open.delete(id); } else pins.push(id);
    S.updateSettings({ pinnedFolds: pins });
  }

  function fold(f, st, pinned) {
    const head = [
      el('span', { class: 'fold__icon fold__icon--' + f.tone }, I.get(f.icon, 17)),
      el('span', { class: 'fold__txt' }, [el('strong', { text: f.title }), el('small', { class: 'fold__summary', text: f.summary(st) })]),
      el('button', {
        type: 'button', class: 'fold__pin' + (pinned ? ' is-on' : ''), 'aria-pressed': String(pinned), 'data-focus-key': 'pin-' + f.id,
        'aria-label': (pinned ? 'Desfijar ' : 'Fijar arriba y abierto: ') + f.title, title: pinned ? 'Desfijar' : 'Fijar arriba',
        on: { click: function (ev) { ev.preventDefault(); ev.stopPropagation(); togglePin(f.id); } }
      }, I.get('pin', 15))
    ];
    if (pinned) {
      return el('section', { class: 'fold is-pinned' }, [el('div', { class: 'fold__sum' }, head), el('div', { class: 'fold__body' }, f.body(st))]);
    }
    const d = el('details', { class: 'fold', open: open.has(f.id) }, [
      el('summary', { class: 'fold__sum', 'data-focus-key': 'fold-' + f.id }, head.concat([el('span', { class: 'fold__chev' }, I.get('chevronDown', 16))])),
      el('div', { class: 'fold__body' }, open.has(f.id) ? f.body(st) : null)
    ]);
    // El contenido se pinta al abrir: los apartados cerrados no calculan nada.
    d.addEventListener('toggle', function () {
      if (d.open) {
        open.add(f.id);
        const b = d.querySelector('.fold__body');
        if (!b.firstChild) b.appendChild(f.body(S.settings()));
      } else open.delete(f.id);
    });
    return d;
  }

  UOS.views.settings = {
    nav: 'settings',
    title: function () { return 'Ajustes'; },
    render: function () {
      const st = S.settings();
      const pins = st.pinnedFolds;
      const rank = function (f, i) { const p = pins.indexOf(f.id); return p > -1 ? p : 100 + i; };
      const list = FOLDS.map(function (f, i) { return { f: f, r: rank(f, i) }; }).sort(function (a, b) { return a.r - b.r; });
      return el('div', { class: 'page page--narrow' }, [
        ui.pageHead({ title: 'Ajustes', subtitle: 'Pulsa la chincheta de un apartado para dejarlo fijo y abierto arriba.' }),
        el('div', { class: 'folds' }, list.map(function (x) { return fold(x.f, st, pins.indexOf(x.f.id) > -1); }))
      ]);
    }
  };

  UOS.feature = UOS.feature || {};
  UOS.feature.settings = { saveCopy: saveCopy, saveFullCopy: saveFullCopy, importCopy: importCopy };
})();
