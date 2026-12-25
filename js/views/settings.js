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

  /**
   * Antes de importar o combinar: recuerda hacer una copia. No la hace la app; la haces tú
   * con el botón o sigues sin ella. Devuelve false si se cancela.
   */
  function remindBackup(action) {
    if (!S.counts().subjects && !S.counts().records) return Promise.resolve(true);   // aquí no hay nada que perder
    return new Promise(function (resolve) {
      let answer = false;
      const m = ui.modal({
        title: '¿Tienes una copia de lo de ahora?', size: 'sm', live: true,
        body: function () {
          const at = S.settings().lastBackupAt;
          const fresh = at && Date.now() - at < 3600000;
          return el('div', { class: 'stack' }, [
            el('p', { text: 'Vas a ' + action + '. Si algo no sale como esperas, solo podrás volver atrás con una copia guardada antes.' }),
            el('p', { class: 'persist', 'data-state': fresh ? 'ok' : 'risk' }, [I.get(fresh ? 'shield' : 'alert', 14),
              el('span', { text: at ? 'Tu última copia: ' + U.fmtStamp(at) + (fresh ? '' : '. Lo que hayas cambiado después no está en ella.') : 'Nunca has guardado una copia en este dispositivo.' })]),
            el('div', null, ui.button(isTouch() ? 'Compartir copia ahora' : 'Descargar copia ahora', { icon: isTouch() ? 'upload' : 'download', onClick: saveCopy }))
          ]);
        },
        actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Seguir', kind: 'primary', primary: true, onClick: function () { answer = true; m.close(true); return false; } }],
        onClose: function () { resolve(answer); }
      });
    });
  }

  async function importCopy() {
    const files = await ui.pickFiles({ multiple: false, accept: '.json,.txt,.zip,application/json,text/plain,application/zip' });
    if (!files.length) return;
    const file = files[0];
    const isZip = /\.zip$/i.test(file.name) || /zip/.test(file.type);
    let parsed;
    try { parsed = isZip ? await readZip(file) : S.parseBackup(await file.text()); } catch (err) { ui.toast(err.message, { type: 'error' }); return; }
    if (!(await remindBackup('reemplazar los datos de este dispositivo por los del archivo'))) return;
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
        c.events ? U.plural(c.events, 'evento del calendario', 'eventos del calendario') : '',
        c.records ? U.plural(c.records, 'asignatura del expediente', 'asignaturas del expediente') : ''
      ].filter(Boolean),
      note: now.subjects ? 'Ahora tienes ' + U.plural(now.subjects, 'asignatura', 'asignaturas') + ' en este dispositivo. Para juntar los datos de dos dispositivos sin perder nada, usa «Combinar archivo» en «Móvil y ordenador».' : '',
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

  /* ── Varios dispositivos: combinar una copia sin reemplazar ── */

  const COL_NAMES = {
    subjects: ['Asignaturas', 'f'], units: ['Temas', 'm'], documents: ['Documentos (la lista)', 'm'], notes: ['Apuntes', 'm'],
    assessments: ['Evaluaciones', 'f'], sessions: ['Sesiones de estudio', 'f'], events: ['Eventos del calendario', 'm'], records: ['Expediente', 'f']
  };
  const adj = function (n, g, root) { return n + ' ' + root + (g === 'f' ? 'a' : 'o') + (n === 1 ? '' : 's'); };

  function mergeLines(stats) {
    const lines = [];
    Object.keys(COL_NAMES).forEach(function (c) {
      const s = stats.byCol[c], g = COL_NAMES[c][1];
      if (!s) return;
      const bits = [];
      if (s.added) bits.push(adj(s.added, g, 'nuev'));
      if (s.updated) bits.push(adj(s.updated, g, 'actualizad'));
      if (s.removed) bits.push(adj(s.removed, g, 'borrad'));
      if (bits.length) lines.push(COL_NAMES[c][0] + ': ' + bits.join(', '));
    });
    if (stats.settings) lines.push('Ajustes (perfil, carrera, horas de estudio): los del otro dispositivo, que son más recientes');
    return lines;
  }

  async function mergeCopy() {
    const files = await ui.pickFiles({ multiple: false, accept: '.json,.txt,.zip,application/json,text/plain,application/zip' });
    if (!files.length) return;
    const file = files[0];
    const isZip = /\.zip$/i.test(file.name) || /zip/.test(file.type);
    let parsed;
    try { parsed = isZip ? await readZip(file) : S.parseBackup(await file.text()); } catch (err) { ui.toast(err.message, { type: 'error' }); return; }
    const plan = S.planMerge(parsed);
    const lines = mergeLines(plan.stats);
    // De una copia completa, el contenido de los documentos que aquí no está.
    const fileIds = new Set(Array.from(plan.state.documents.values()).map(function (d) { return d.fileId; }));
    const filesIn = isZip ? parsed.zipFiles.filter(function (z) { return fileIds.has(z.fileId) && !S.hasFile(z.fileId); }) : [];
    if (filesIn.length) lines.push('Contenido de ' + U.plural(filesIn.length, 'documento', 'documentos') + ' que aquí no estaba');
    if (!lines.length) {
      S.updateSettings({ lastSyncAt: Date.now() });
      ui.toast('Los dos dispositivos ya tenían lo mismo: no hay nada que combinar.', { type: 'success' });
      return;
    }
    if (!(await remindBackup('combinar los datos de este dispositivo con los del archivo'))) return;
    const when = parsed.exportedAt && !isNaN(Date.parse(parsed.exportedAt)) ? U.fmtStamp(Date.parse(parsed.exportedAt)) : '';
    const ok = await ui.confirm({
      title: 'Combinar con otro dispositivo',
      message: 'Se juntará lo de este archivo' + (when ? ' (' + when + ')' : '') + ' con lo de aquí. De cada cosa se queda la versión cambiada más tarde. Cambiará:',
      details: lines,
      note: plan.stats.removed ? 'Lo que se borra es lo que borraste en el otro dispositivo.' : '',
      confirmLabel: 'Combinar'
    });
    if (!ok) return;
    const stats = await S.mergeData(parsed);
    if (!stats) return;
    let restored = 0;
    for (const z of filesIn) {
      if (!S.documents().some(function (d) { return d.fileId === z.fileId; })) continue;
      try { restored += await S.putFiles([{ fileId: z.fileId, blob: new Blob([await z.entry.blob()], { type: z.mime || '' }) }]); } catch (err) { /* se queda como «falta el archivo» */ }
    }
    ui.toast('Combinado' + (restored ? ', con ' + U.plural(restored, 'documento', 'documentos') : '') +
      '. Para que el otro dispositivo quede igual, pásale ahora un archivo de aquí y combínalo allí.', {
      type: 'success', duration: 10000,
      action: { label: isTouch() ? 'Compartir archivo' : 'Descargar archivo', onClick: saveCopy }
    });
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
          ' (' + U.fmtBytes(c.bytes) + '), apuntes, evaluaciones, el expediente y los ajustes de este navegador. No se puede deshacer.' }),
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

  /* ── Diagnóstico ─────────────────────────────────────────── */

  const DIAG_NAMES = { subjects: 'Asignaturas', units: 'Temas', documents: 'Documentos (la lista)', files: 'Archivos de los documentos', notes: 'Apuntes',
    assessments: 'Evaluaciones', sessions: 'Sesiones de estudio', events: 'Eventos del calendario', records: 'Expediente' };

  async function runDiagnose(btn, out) {
    btn.disabled = true;
    U.clear(out);
    out.appendChild(el('p', { class: 'small muted', text: 'Revisando…' }));
    let r;
    try { r = await S.diagnose(); } catch (err) {
      r = { rows: [], problems: [{ level: 'error', text: 'No se ha podido leer lo guardado: ' + (err && err.message ? err.message : err) }], bytes: 0 };
    }
    btn.disabled = false;
    const serious = r.problems.filter(function (p) { return p.level !== 'info'; }).length;
    // Los nombres internos de cada colección, en castellano.
    const human = function (t) { return Object.keys(DIAG_NAMES).reduce(function (s, k) { return s.split('«' + k + '»').join('«' + DIAG_NAMES[k] + '»'); }, t); };
    U.clear(out);
    [
      el('p', { class: 'persist', 'data-state': serious ? 'risk' : 'ok' }, [I.get(serious ? 'alert' : 'shield', 14),
        el('span', { text: serious ? 'Hay ' + U.plural(serious, 'cosa que mirar', 'cosas que mirar') + ':' : 'Todo bien: nada dañado, y una copia hecha ahora se podría recuperar entera.' })]),
      r.problems.length ? el('ul', { class: 'diag__list' }, r.problems.map(function (p) { return el('li', { class: 'diag__item diag__item--' + p.level, text: human(p.text) }); })) : null,
      r.rows.some(function (x) { return x.bad && x.col !== 'files'; }) && r.backupOk ? el('p', { class: 'small muted', text: 'Para quitar lo dañado: guarda una copia y vuelve a importarla aquí. Lo demás se queda igual.' }) : null,
      r.rows.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table rtable' }, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Qué' }), el('th', { scope: 'col', class: 'num', text: 'Cuántos' }), el('th', { scope: 'col', class: 'num', text: 'Ocupan' }), el('th', { scope: 'col', class: 'num', text: 'Dañados' })])),
        el('tbody', null, r.rows.map(function (x) {
          return el('tr', null, [el('td', { text: DIAG_NAMES[x.col] || x.col }), el('td', { class: 'num', text: String(x.n) }), el('td', { class: 'num', text: x.n ? U.fmtBytes(x.bytes) : '—' }),
            el('td', { class: 'num' }, x.bad ? ui.badge(String(x.bad), 'danger') : el('span', { class: 'muted', text: '0' }))]);
        })),
        el('tfoot', null, el('tr', null, [el('th', { scope: 'row', text: 'Total' }), el('td', { class: 'num', text: String(r.rows.reduce(function (n, x) { return n + x.n; }, 0)) }), el('td', { class: 'num', text: U.fmtBytes(r.bytes) }), el('td')]))
      ])) : null,
      el('p', { class: 'small muted', text: 'Revisado ' + U.fmtStamp(Date.now()) + '. Solo ha leído los datos: no ha cambiado nada.' })
    ].forEach(function (n) { if (n) out.appendChild(n); });
  }

  /* ── Apartados ───────────────────────────────────────────── */

  function themeName(t) { return t === 'light' ? 'Claro' : t === 'dark' ? 'Oscuro' : t === 'paper' ? 'Papel' : 'Automático'; }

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
      summary: function (st) {
        return 'Tema ' + themeName(st.theme).toLowerCase() + (st.theme === 'auto' ? ' (ahora ' + (ui.resolvedTheme('auto') === 'dark' ? 'oscuro' : 'claro') + ')' : '') +
          ' · ' + U.nameOf(U.ACCENTS, st.look.accent).toLowerCase() + ' · letra ' + U.nameOf(U.TEXT_SIZES, st.look.text).toLowerCase();
      },
      body: function (st) {
        const look = function (patch) { S.updateSettings({ look: Object.assign({}, S.settings().look, patch) }); };
        const theme = el('div', { class: 'theme-picker', role: 'radiogroup', 'aria-label': 'Tema' }, [['auto', 'monitor'], ['light', 'sun'], ['paper', 'book'], ['dark', 'moon']].map(function (x) {
          const on = st.theme === x[0];
          return el('button', {
            type: 'button', role: 'radio', 'aria-checked': String(on), class: 'theme-picker__btn' + (on ? ' is-on' : ''), 'data-focus-key': 'theme-' + x[0],
            on: { click: function () { S.updateSettings({ theme: x[0] }); ui.applyTheme(x[0]); } }
          }, [el('span', { class: 'theme-picker__swatch theme-picker__swatch--' + x[0] }), I.get(x[1], 16), el('span', { text: themeName(x[0]) })]);
        }));
        const accents = el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Color principal' }, U.ACCENTS.map(function (c) {
          const r = el('input', { type: 'radio', name: 'look-accent', value: c.id, checked: st.look.accent === c.id, 'aria-label': c.name, 'data-focus-key': 'accent-' + c.id });
          r.addEventListener('change', function () { look({ accent: c.id }); });
          return el('label', { class: 'swatch', title: c.name, style: { '--c': c.hex } }, [r, el('span', { class: 'swatch__dot' }, I.get('check', 14))]);
        }));
        const seg = function (name, list, value, onPick) {
          return el('div', { class: 'seg', role: 'radiogroup' }, list.map(function (o) {
            const r = el('input', { type: 'radio', name: name, value: o.id, checked: value === o.id, 'data-focus-key': name + '-' + o.id });
            r.addEventListener('change', function () { onPick(o.id); });
            return el('label', { class: 'seg__item' }, [r, el('span', { text: o.name })]);
          }));
        };
        const field = function (label, control, hint) {
          return el('div', { class: 'field' }, [el('span', { class: 'field__label', text: label }), control, hint ? el('p', { class: 'field__hint', text: hint }) : null]);
        };
        // Barra inferior del móvil: 4 botones a elegir; si se elige uno que ya está, se cambian de sitio.
        const tabs = st.tabbar;
        const tabSelects = el('div', { class: 'tabcfg' }, tabs.map(function (id, i) {
          const sel = el('select', { class: 'input select', 'aria-label': 'Botón ' + (i + 1), 'data-focus-key': 'tab-' + i },
            U.NAV_ITEMS.map(function (o) { return el('option', { value: o.id, text: o.name }); }));
          sel.value = id;
          sel.addEventListener('change', function () {
            const next = tabs.slice();
            const j = next.indexOf(sel.value);
            if (j > -1) next[j] = next[i];
            next[i] = sel.value;
            S.updateSettings({ tabbar: next });
          });
          return sel;
        }).concat([el('span', { class: 'tabcfg__fixed', text: 'Ajustes' })]));
        return el('div', { class: 'stack' }, [
          field('Tema', theme),
          field('Color principal', accents, 'El de los botones, los enlaces y lo marcado. Los colores de las asignaturas no cambian.'),
          field('Tamaño de letra', seg('look-text', U.TEXT_SIZES, st.look.text, function (v) { look({ text: v }); })),
          field('Densidad', seg('look-density', U.DENSITIES, st.look.density, function (v) { look({ density: v }); }), 'Compacta: menos espacio entre tarjetas y filas, para ver más de un vistazo.'),
          field('Filtro de periodo y curso', seg('scope-mode', [{ id: 'shared', name: 'El mismo en todas las pantallas' }, { id: 'screen', name: 'Uno en cada pantalla' }], st.scopeMode,
            function (v) { S.updateSettings({ scopeMode: v }); }), 'Con «uno en cada pantalla», el inicio, Asignaturas, Evaluaciones, Calendario y Expediente recuerdan cada uno el suyo.'),
          field('Barra inferior del móvil', tabSelects, 'Elige los cuatro botones de abajo y su orden. Ajustes va siempre el último.'),
          field('Inicio', el('div', null, ui.button('Personalizar el inicio', { icon: 'home', onClick: function () { UOS.feature.dashboard.openCustomize(); } })),
            'Qué tarjetas salen en el inicio y en qué orden.'),
          el('p', { class: 'small muted', text: 'El aspecto es de este dispositivo: no cambia al combinar con el otro.' })
        ]);
      }
    },
    {
      id: 'cronometro', title: 'Cronómetro', icon: 'stopwatch', tone: 'amber',
      summary: function (st) { const p = st.pomodoro; return p.on ? 'Por bloques: ' + p.work + ' min y ' + p.rest + ' de descanso' : 'Cuenta seguido, sin bloques'; },
      body: function (st) {
        const p = st.pomodoro;
        const set = function (patch) { S.updateSettings({ pomodoro: Object.assign({}, S.settings().pomodoro, patch) }); };
        const on = el('input', { type: 'checkbox', checked: p.on, 'data-focus-key': 'pomo-on' });
        on.addEventListener('change', function () { set({ on: on.checked }); });
        const num = function (key, label, min, max) {
          const i = el('input', { class: 'input', type: 'number', min: min, max: max, step: 1, inputmode: 'numeric', value: String(p[key]), 'data-focus-key': 'pomo-' + key });
          i.addEventListener('change', function () { const patch = {}; patch[key] = i.value === '' ? null : Number(i.value); set(patch); });
          return el('label', { class: 'field field--third' }, [el('span', { class: 'field__label', text: label }), i]);
        };
        return el('div', { class: 'stack' }, [
          el('p', { class: 'muted', text: 'Por bloques (técnica pomodoro): avisa con un sonido al terminar cada bloque, se para mientras descansas y te avisa para seguir. Solo cuenta el tiempo de los bloques.' }),
          el('label', { class: 'toggle' }, [on, el('span', { class: 'toggle__track' }), el('span', { class: 'toggle__label', text: 'Estudiar por bloques' })]),
          el('div', { class: 'form' }, [num('work', 'Bloque (min)', 5, 120), num('rest', 'Descanso (min)', 1, 60), num('longRest', 'Descanso largo (min)', 0, 60)]),
          el('p', { class: 'small muted', text: 'El descanso largo toca cada 4 bloques (0: sin descanso largo). Los cambios valen para las sesiones que empieces a partir de ahora; también se puede elegir al empezar. En el móvil, con la pantalla apagada, el aviso llega al volver a la app y el cronómetro cuenta solo hasta el final del bloque.' })
        ]);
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
          el('p', { class: 'muted', text: 'Tus datos solo existen en este navegador (para tener lo mismo en el móvil y en el ordenador, mira «Móvil y ordenador»). La copia guarda asignaturas, temas, apuntes, evaluaciones, sesiones de estudio, eventos y ajustes, y la lista de documentos (sin su contenido: es ligera y se puede hacer a menudo).' }),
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
      id: 'dispositivos', title: 'Móvil y ordenador', icon: 'monitor', tone: 'indigo',
      summary: function (st) { return st.lastSyncAt ? 'Última combinación ' + U.relTime(st.lastSyncAt) : 'Tener lo mismo en los dos, sin reemplazar nada'; },
      body: function (st) {
        const label = isTouch() ? 'Compartir archivo' : 'Descargar archivo';
        return el('div', { class: 'stack' }, [
          el('p', { class: 'muted', text: 'Cada dispositivo guarda sus datos en su navegador. Para tener lo mismo en los dos, pasa un archivo de uno a otro (Drive, correo, cable…) y combínalo: se juntan los cambios de los dos, también lo borrado, y de cada cosa se queda la versión más reciente. No pasa por ningún servidor.' }),
          el('ol', { class: 'sync-steps' }, [
            el('li', { text: 'Donde hiciste cambios: «' + label + '».' }),
            el('li', { text: 'En el otro dispositivo: «Combinar archivo» y elige ese archivo.' }),
            el('li', { text: 'Si también cambiaste cosas en el otro, haz lo mismo al revés.' })
          ]),
          el('div', { class: 'btn-row' }, [
            ui.button(label, { kind: 'primary', icon: isTouch() ? 'upload' : 'download', onClick: saveCopy }),
            ui.button('Combinar archivo', { icon: 'refresh', onClick: mergeCopy })
          ]),
          el('p', { class: 'small muted', text: 'Viajan tus datos y la lista de documentos, no su contenido: un documento subido en el otro dispositivo aparece aquí como «falta el archivo» hasta que lo subas aquí o combines una copia completa (.zip). Si creaste la misma asignatura por separado en los dos, saldrá dos veces: borra la que sobre.' }),
          st.lastSyncAt ? el('p', { class: 'small muted', text: 'Última combinación: ' + U.fmtStamp(st.lastSyncAt) + '.' }) : null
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
        const diagOut = el('div', { class: 'stack stack--tight diag' });
        const diagBtn = ui.button('Hacer diagnóstico', { icon: 'shield', onClick: function () { runDiagnose(diagBtn, diagOut); } });
        const diag = el('div', { class: 'full-copy' }, [
          el('div', null, [el('p', { class: 'full-copy__title', text: 'Diagnóstico' }),
            el('p', { class: 'small muted', text: 'Cuántos datos hay de cada tipo, cuánto ocupan y si hay algo dañado. Solo mira: no cambia nada.' })]), diagBtn]);
        const box = el('div', { class: 'stack' }, [
          el('div', { class: 'mini-stats mini-stats--5' }, [
            ['subjects', 'asignaturas'], ['units', 'temas'], ['documents', 'documentos'], ['notes', 'apuntes'], ['assessments', 'evaluaciones']
          ].map(function (x) { return el('div', { class: 'mini-stat' }, [el('strong', { text: String(c[x[0]]) }), el('span', { text: x[1] })]); })),
          el('p', { class: 'small', text: 'Documentos: ' + U.fmtBytes(c.bytes) + '. Se guardan en IndexedDB, dentro del navegador, sin el límite de 5 MB de las otras apps.' }),
          el('p', { class: 'small muted', 'data-k': 'usage', text: 'Calculando espacio…' }),
          el('p', { class: 'persist small', 'data-k': 'persist', hidden: true }),
          el('div', { class: 'btn-row' }, [el('button', { type: 'button', class: 'btn btn--secondary btn--sm', 'data-almacen': '1', text: 'Espacio de todas tus apps' })]),
          diag, diagOut,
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
          ui.link('#/novedades', [I.get('list', 15), el('span', { text: 'Registro de cambios desde la primera versión' })], 'btn btn--secondary btn--sm'),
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
  UOS.feature.settings = { saveCopy: saveCopy, saveFullCopy: saveFullCopy, importCopy: importCopy, mergeCopy: mergeCopy };
})();
