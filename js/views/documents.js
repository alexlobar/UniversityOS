/* University OS — documentos de una asignatura: subir (botón o arrastrar),
   ver dentro de la app cuando el navegador puede, descargar, editar,
   reemplazar y eliminar. Los archivos se guardan en IndexedDB. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const filters = {};                       // por asignatura: { q, category, unit }
  const f = function (sid) { return filters[sid] || (filters[sid] = { q: '', category: '', unit: '' }); };
  const isTouch = function () { return window.matchMedia && matchMedia('(pointer: coarse)').matches; };

  const MIME = { pdf: 'application/pdf', image: 'image/*', text: 'text/plain' };

  /* ── Subir ───────────────────────────────────────────────── */

  async function upload(sid, opts) {
    const files = await ui.pickFiles({ multiple: true });
    if (files.length) await addFiles(sid, files, opts);
  }

  async function addFiles(sid, files, opts) {
    const total = files.reduce(function (n, x) { return n + x.size; }, 0);
    const wait = files.length > 1 || total > 5 * 1048576
      ? ui.toast('Guardando ' + U.plural(files.length, 'archivo', 'archivos') + ' (' + U.fmtBytes(total) + ')…', { duration: 120000 })
      : null;
    const docs = await S.addDocuments(sid, files, opts);
    if (wait) wait.remove();
    if (!docs || !docs.length) return;
    ui.toast(docs.length === 1 ? '«' + docs[0].name + '» guardado' : docs.length + ' documentos guardados', {
      type: 'success',
      action: docs.length === 1 ? { label: 'Editar', onClick: function () { openEdit(docs[0].id); } } : null
    });
  }

  /* ── Ver y descargar ─────────────────────────────────────── */

  async function blobOf(d) {
    if (!S.hasFile(d.fileId)) return null;
    const blob = await S.getFile(d.fileId);
    if (!blob) return null;
    // Sin tipo, el navegador no sabe mostrar un PDF: se le pone el que corresponde.
    const kind = U.fileKind(d.name, d.mime);
    if (!blob.type && MIME[kind] && kind !== 'image') return new Blob([blob], { type: MIME[kind] });
    return blob;
  }

  async function download(id) {
    const d = S.document(id);
    if (!d) return;
    const blob = await blobOf(d);
    if (!blob) { offerReupload(d); return; }
    ui.downloadBlob(blob, d.name);
  }

  function offerReupload(d) {
    ui.confirm({
      title: 'El archivo no está en este dispositivo',
      message: '«' + d.name + '» viene de una copia de seguridad: la copia guarda la lista de documentos, pero no su contenido. ' +
        '¿Quieres volver a subir el archivo?',
      confirmLabel: 'Elegir archivo'
    }).then(function (ok) { if (ok) replace(d.id); });
  }

  /**
   * Word, PowerPoint, Excel…: el texto sacado del archivo (sin formato ni imágenes),
   * con un buscador dentro. Las palabras de find salen marcadas y se va a la primera.
   */
  function textView(t, find) {
    const box = el('div', { class: 'doctext__body' });
    const count = el('span', { class: 'doctext__count muted', 'aria-live': 'polite' });
    let marks = [], cur = -1;
    const input = el('input', { type: 'search', class: 'input input--sm doctext__find', placeholder: 'Buscar en este documento', 'aria-label': 'Buscar en este documento', value: find || '' });

    function go(i) {
      if (!marks.length) return;
      if (cur > -1 && marks[cur]) marks[cur].classList.remove('is-current');
      cur = (i + marks.length) % marks.length;
      marks[cur].classList.add('is-current');
      marks[cur].scrollIntoView({ block: 'center' });
      count.textContent = (cur + 1) + ' de ' + marks.length + (marks.length >= 300 ? '+' : '');
    }
    function paint(scroll) {
      const words = U.norm(input.value.trim()).split(/\s+/).filter(Boolean);
      U.clear(box);
      const parts = t.parts && t.parts.length ? t.parts : [{ label: '', start: 0 }];
      let left = 300;
      parts.forEach(function (p, i) {
        const end = i + 1 < parts.length ? parts[i + 1].start : t.text.length;
        const nodes = U.markText(t.text.slice(p.start, end).trim(), words, left);
        left -= nodes.filter(function (n) { return n.nodeName === 'MARK'; }).length;
        box.appendChild(el('section', { class: 'doctext__part' }, [
          p.label ? el('h3', { class: 'doctext__label', text: p.label }) : null,
          el('div', { class: 'doctext__text' }, nodes)
        ]));
      });
      marks = Array.prototype.slice.call(box.querySelectorAll('mark'));
      cur = -1;
      count.textContent = words.length ? (marks.length ? marks.length + (marks.length >= 300 ? '+' : '') + ' en el documento' : 'No aparece') : '';
      if (scroll && marks.length) requestAnimationFrame(function () { go(0); });
    }
    const later = U.debounce(function () { paint(true); }, 250);
    input.addEventListener('input', later);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); later.flush(); go(ev.shiftKey ? cur - 1 : cur + 1); }
    });
    paint(!!find);
    return el('div', { class: 'doctext' }, [
      el('div', { class: 'doctext__bar' }, [
        input, count,
        ui.iconButton('chevronUp', 'Anterior', function () { go(cur - 1); }, { size: 'sm' }),
        ui.iconButton('chevronDown', 'Siguiente', function () { go(cur + 1); }, { size: 'sm' })
      ]),
      el('p', { class: 'doctext__note muted', text: (t.parts && t.parts.length ? 'Solo el texto de cada diapositiva' : 'Solo el texto') + ', sin formato ni imágenes. Para verlo tal cual, descárgalo.' }),
      box
    ]);
  }

  async function openViewer(id, opts) {
    const o = opts || {};
    const d = S.document(id);
    if (!d) return;
    const blob = await blobOf(d);
    if (!blob) { offerReupload(d); return; }
    const kind = U.fileKind(d.name, d.mime);
    const url = URL.createObjectURL(blob);
    let content, bodyKind = kind;
    const office = (kind === 'doc' || kind === 'slides' || kind === 'sheet') && UOS.extract.kindOf(d.name, d.mime);
    const t = office ? await UOS.extract.textFor(d, blob) : null;

    if (t && t.text) {
      content = textView(t, o.find);
      bodyKind = 'textdoc';
    } else if (kind === 'pdf' && !isTouch()) {
      content = el('iframe', { class: 'viewer__frame', src: url, title: d.name });
    } else if (kind === 'image') {
      content = el('img', { class: 'viewer__img', src: url, alt: d.name });
    } else if (kind === 'video') {
      content = el('video', { class: 'viewer__media', src: url, controls: true });
    } else if (kind === 'audio') {
      content = el('audio', { class: 'viewer__audio', src: url, controls: true });
    } else if (kind === 'text' && blob.size < 2 * 1048576) {
      content = el('pre', { class: 'viewer__text', text: await blob.text() });
    } else {
      const reason = kind === 'pdf'
        ? 'En el móvil, el navegador no muestra PDFs dentro de una página. Ábrelo con el visor de PDF del teléfono.'
        : kind === 'slides' || kind === 'doc' || kind === 'sheet'
          ? (t && t.error ? t.error + ' ' : office && t ? 'No tiene texto que mostrar (¿solo imágenes?). ' : '') +
            'Los navegadores no pueden mostrar archivos de Office sin enviarlos a un servicio externo, y aquí nada sale de tu dispositivo. Descárgalo para abrirlo con PowerPoint, Word o Excel.'
          : 'Este tipo de archivo no se puede mostrar en el navegador. Descárgalo para abrirlo con su aplicación.';
      content = ui.empty({
        icon: kind === 'slides' ? 'slides' : 'file',
        title: kind === 'pdf' ? 'Abrir el PDF' : 'Vista previa no disponible',
        text: reason,
        actions: [
          ui.button('Descargar', { kind: 'primary', icon: 'download', onClick: function () { ui.downloadBlob(blob, d.name); } }),
          kind === 'pdf' ? ui.button('Abrir', { icon: 'external', onClick: function () { window.open(url, '_blank', 'noopener'); } }) : null
        ]
      });
    }

    const unit = d.unitId ? S.unit(d.unitId) : null;
    ui.modal({
      title: d.name,
      subtitle: [U.KIND_LABEL[kind], U.fmtBytes(d.size), unit ? unit.title : ''].filter(Boolean).join(' · '),
      size: 'xl',
      className: 'viewer',
      body: el('div', { class: 'viewer__body viewer__body--' + bodyKind }, content),
      headExtra: el('div', { class: 'viewer__tools' }, [
        // Solo lo que el navegador sabe mostrar; un .pptx en otra pestaña solo se descargaría.
        ['pdf', 'image', 'video', 'audio', 'text'].indexOf(kind) > -1
          ? ui.button('', { icon: 'external', kind: 'ghost', title: 'Abrir en una pestaña nueva', onClick: function () { window.open(url, '_blank', 'noopener'); } })
          : null,
        ui.button('', { icon: 'download', kind: 'ghost', title: 'Descargar', onClick: function () { ui.downloadBlob(blob, d.name); } })
      ]),
      // Se revoca con margen: una pestaña abierta desde aquí puede seguir leyéndolo.
      onClose: function () { setTimeout(function () { URL.revokeObjectURL(url); }, 60000); }
    });
  }

  /* ── Editar, reemplazar, eliminar ────────────────────────── */

  function unitOptions(sid) {
    return [{ id: '', name: 'Sin tema' }].concat(S.units(sid).map(function (u, i) { return { id: u.id, name: (i + 1) + '. ' + u.title }; }));
  }

  function openEdit(id) {
    const d = S.document(id);
    if (!d) return;
    const form = ui.form([
      { name: 'name', label: 'Nombre', required: true, maxlength: 255, autofocus: true },
      { name: 'category', label: 'Categoría', type: 'select', options: U.DOC_CATEGORIES, width: 'half' },
      { name: 'unitId', label: 'Tema', type: 'select', options: unitOptions(d.subjectId), width: 'half' }
    ], { name: d.name, category: d.category, unitId: d.unitId || '' }, { onSubmit: function () { if (save()) m.close(true); } });
    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      S.updateDocument(d.id, { name: v.name, category: v.category, unitId: v.unitId || null });
      ui.toast('Documento actualizado', { type: 'success' });
      return true;
    }
    const m = ui.modal({
      title: 'Editar documento', size: 'sm', body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }]
    });
  }

  async function replace(id) {
    const d = S.document(id);
    if (!d) return;
    const files = await ui.pickFiles({ multiple: false });
    if (!files.length) return;
    if (await S.replaceFile(id, files[0])) ui.toast('Archivo de «' + d.name + '» actualizado', { type: 'success' });
  }

  async function remove(id) {
    const d = S.document(id);
    if (!d) return;
    const ok = await ui.confirm({
      title: 'Eliminar documento',
      message: '«' + d.name + '» (' + U.fmtBytes(d.size) + ') se borrará de este dispositivo. No se puede deshacer.',
      confirmLabel: 'Eliminar', danger: true
    });
    if (ok && await S.deleteDocument(id)) ui.toast('Documento eliminado', { type: 'success' });
  }

  function docMenu(anchor, d) {
    const missing = !S.hasFile(d.fileId);
    ui.menu(anchor, [
      { label: 'Ver', icon: 'eye', disabled: missing, onClick: function () { openViewer(d.id); } },
      { label: 'Descargar', icon: 'download', disabled: missing, onClick: function () { download(d.id); } },
      { label: 'Editar nombre, categoría y tema', icon: 'edit', onClick: function () { openEdit(d.id); } },
      { label: missing ? 'Volver a subir el archivo' : 'Reemplazar por otra versión', icon: 'upload', onClick: function () { replace(d.id); } },
      UOS.feature.repeat.menuItem(d.subjectId, d.id),
      'sep',
      { label: 'Eliminar', icon: 'trash', danger: true, onClick: function () { remove(d.id); } }
    ]);
  }

  /* ── Vista ───────────────────────────────────────────────── */

  function row(d, o) {
    o = o || {};
    const kind = U.fileKind(d.name, d.mime);
    const missing = !S.hasFile(d.fileId);
    const unit = !o.compact && d.unitId ? S.unit(d.unitId) : null;
    return el('div', { class: 'drow' + (missing ? ' is-missing' : '') + (o.compact ? ' drow--compact' : '') }, [
      ui.fileIcon(kind),
      el('button', {
        type: 'button', class: 'drow__main', 'data-focus-key': 'doc-' + d.id,
        title: missing ? 'El archivo no está en este dispositivo' : 'Ver ' + d.name,
        on: { click: function () { if (missing) offerReupload(d); else openViewer(d.id); } }
      }, [
        el('span', { class: 'drow__name', text: d.name }),
        el('span', { class: 'drow__meta', text: [
          o.compact ? '' : U.nameOf(U.DOC_CATEGORIES, d.category),
          unit ? unit.title : '',
          U.fmtBytes(d.size),
          o.compact ? '' : U.relTime(d.createdAt)
        ].filter(Boolean).join(' · ') })
      ]),
      UOS.feature.repeat.badge(d.subjectId, d.id),
      missing ? ui.badge(o.compact ? 'Falta' : 'No está en este dispositivo', 'warning') : null,
      el('span', { class: 'drow__actions' }, [
        o.compact || missing ? null : ui.iconButton('download', 'Descargar', function () { download(d.id); }, { size: 'sm', className: 'hide-touch' }),
        ui.iconButton('more', 'Más acciones', function (ev) { docMenu(ev.currentTarget, d); }, { size: 'sm' })
      ])
    ]);
  }

  /** Acepta archivos soltados encima del panel. */
  function makeDropzone(node, sid, getOpts) {
    let depth = 0;
    const hasFiles = function (ev) { return ev.dataTransfer && Array.from(ev.dataTransfer.types || []).indexOf('Files') > -1; };
    node.addEventListener('dragenter', function (ev) { if (!hasFiles(ev)) return; ev.preventDefault(); depth++; node.classList.add('is-dragover'); });
    node.addEventListener('dragover', function (ev) { if (!hasFiles(ev)) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; });
    node.addEventListener('dragleave', function () { depth = Math.max(0, depth - 1); if (!depth) node.classList.remove('is-dragover'); });
    node.addEventListener('drop', function (ev) {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      depth = 0;
      node.classList.remove('is-dragover');
      const files = Array.from(ev.dataTransfer.files || []);
      if (files.length) addFiles(sid, files, getOpts());
    });
  }

  function renderTab(s) {
    const st = f(s.id);
    const all = S.documents(s.id);
    const units = S.units(s.id);
    if (st.unit && !units.some(function (u) { return u.id === st.unit; })) st.unit = '';
    const q = U.norm(st.q);
    const list = all.filter(function (d) {
      if (st.category && d.category !== st.category) return false;
      if (st.unit === '_none' ? d.unitId : st.unit && d.unitId !== st.unit) return false;
      return !q || U.norm(d.name).indexOf(q) > -1;
    });
    const bytes = all.reduce(function (n, d) { return n + d.size; }, 0);
    const uploadOpts = function () { return { unitId: st.unit && st.unit !== '_none' ? st.unit : null, category: st.category || null }; };

    const search = el('input', {
      class: 'input input--search', type: 'search', placeholder: 'Buscar por nombre', value: st.q,
      'aria-label': 'Buscar documentos', 'data-focus-key': 'doc-search'
    });
    search.addEventListener('input', function () { st.q = search.value; UOS.router.refresh(); });

    const catSel = el('select', { class: 'input select', 'aria-label': 'Filtrar por categoría' },
      [el('option', { value: '', text: 'Todas las categorías' })].concat(U.DOC_CATEGORIES.map(function (c) { return el('option', { value: c.id, text: c.name }); })));
    catSel.value = st.category;
    catSel.addEventListener('change', function () { st.category = catSel.value; UOS.router.refresh(); });

    const unitSel = el('select', { class: 'input select', 'aria-label': 'Filtrar por tema' },
      [el('option', { value: '', text: 'Todos los temas' }), el('option', { value: '_none', text: 'Sin tema' })]
        .concat(units.map(function (u, i) { return el('option', { value: u.id, text: (i + 1) + '. ' + u.title }); })));
    unitSel.value = st.unit;
    unitSel.addEventListener('change', function () { st.unit = unitSel.value; UOS.router.refresh(); });

    const toolbar = all.length ? el('div', { class: 'toolbar' }, [
      search, catSel, units.length ? unitSel : null,
      el('span', { class: 'toolbar__spacer' }),
      ui.button('Subir', { kind: 'primary', icon: 'upload', onClick: function () { upload(s.id, uploadOpts()); } })
    ]) : null;

    let body;
    if (!all.length) {
      body = el('div', { class: 'dropzone' }, [
        el('div', { class: 'dropzone__icon' }, I.get('upload', 22)),
        el('p', { class: 'dropzone__title', text: 'Arrastra aquí tus PDFs, presentaciones y apuntes' }),
        el('p', { class: 'muted', text: 'O elígelos desde el dispositivo. Se guardan solo en este navegador.' }),
        ui.button('Elegir archivos', { kind: 'primary', icon: 'upload', onClick: function () { upload(s.id); } })
      ]);
    } else if (!list.length) {
      body = ui.empty({ compact: true, icon: 'search', title: 'Ningún documento coincide con el filtro',
        actions: [ui.button('Quitar filtros', { size: 'sm', onClick: function () { st.q = ''; st.category = ''; st.unit = ''; UOS.router.refresh(); } })] });
    } else {
      // Agrupados por categoría, en el orden del catálogo.
      body = el('div', { class: 'stack' }, U.DOC_CATEGORIES.map(function (c) {
        const docs = list.filter(function (d) { return d.category === c.id; });
        if (!docs.length) return null;
        return el('section', { class: 'card card--list' }, [
          el('div', { class: 'group-head' }, [el('h3', { text: c.name }), el('span', { class: 'muted', text: String(docs.length) })]),
          el('div', { class: 'rows' }, docs.map(function (d) { return row(d); }))
        ]);
      }));
    }

    const panel = el('div', { class: 'stack docs-panel' }, [
      toolbar,
      body,
      all.length ? el('p', { class: 'hint' }, [I.get('database', 14), el('span', {
        text: U.plural(all.length, 'documento', 'documentos') + ' · ' + U.fmtBytes(bytes) +
          ' · Puedes arrastrar archivos a esta zona para subirlos' + (st.unit && st.unit !== '_none' ? ' al tema filtrado.' : '.')
      })]) : null,
      el('div', { class: 'docs-panel__drop', 'aria-hidden': 'true' }, [I.get('upload', 28), el('span', { text: 'Suelta para guardar en ' + s.name })])
    ]);
    makeDropzone(panel, s.id, uploadOpts);
    return panel;
  }

  UOS.feature.documents = { renderTab, row, upload, addFiles, openViewer, download, openEdit, replace, remove };
})();
