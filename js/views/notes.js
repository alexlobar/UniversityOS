/* University OS — apuntes personales por asignatura (y opcionalmente por tema).
   Editor con guardado automático: no hay botón de guardar que olvidar. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const filters = {};
  const f = function (sid) { return filters[sid] || (filters[sid] = { q: '', unit: '' }); };

  function excerpt(body, n) {
    const t = String(body || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n).trimEnd() + '…' : t;
  }

  function remove(id) {
    const rec = S.deleteNote(id);
    if (rec) ui.toast('Apunte eliminado', { action: { label: 'Deshacer', onClick: function () { S.restore('notes', rec); } } });
  }

  function togglePin(id) {
    const n = S.note(id);
    if (n) S.saveNote({ id: id, subjectId: n.subjectId, pinned: !n.pinned });
  }

  /**
   * Editor. Un apunte nuevo no se crea hasta que se escribe algo: abrir y
   * cerrar sin escribir no deja apuntes vacíos.
   */
  function openEditor(noteId, defaults) {
    const d = defaults || {};
    const note = noteId ? S.note(noteId) : null;
    const subjectId = note ? note.subjectId : d.subjectId;
    const subject = S.subject(subjectId);
    if (!subject) return;
    let id = note ? note.id : null;
    let pinned = note ? note.pinned : false;

    const title = el('input', { class: 'note-editor__title', placeholder: 'Título', maxlength: 200, value: note ? note.title : '', 'aria-label': 'Título del apunte', autofocus: !note });
    const body = el('textarea', { class: 'note-editor__body', placeholder: 'Escribe tus apuntes…', 'aria-label': 'Texto del apunte' });
    body.value = note ? note.body : '';
    const unitSel = el('select', { class: 'input select input--sm', 'aria-label': 'Tema' },
      [el('option', { value: '', text: 'Sin tema' })].concat(S.units(subjectId).map(function (u, i) {
        return el('option', { value: u.id, text: (i + 1) + '. ' + u.title });
      })));
    unitSel.value = note ? (note.unitId || '') : (d.unitId || '');
    const status = el('span', { class: 'note-editor__status', 'aria-live': 'polite', text: note ? 'Guardado ' + U.relTime(note.updatedAt) : 'Nuevo apunte' });
    const pinBtn = el('button', { type: 'button', class: 'btn btn--ghost btn--icon btn--sm' + (pinned ? ' is-on' : ''), 'aria-pressed': String(pinned), title: 'Fijar arriba' }, I.get('pin', 16));
    const words = el('span', { class: 'note-editor__words' });

    function countWords() {
      const n = (body.value.match(/\S+/g) || []).length;
      words.textContent = U.plural(n, 'palabra', 'palabras');
    }

    // Lo último que se sabe que está guardado: sirve para ver quién ha cambiado qué.
    const snapOf = function (n) { return { title: n.title, body: n.body, unitId: n.unitId || null, pinned: !!n.pinned }; };
    const same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
    const read = function () { return { title: title.value, body: body.value, unitId: unitSel.value || null, pinned: pinned }; };
    let base = read();
    const paintPin = function () { pinBtn.classList.toggle('is-on', pinned); pinBtn.setAttribute('aria-pressed', String(pinned)); };

    /** Otra pestaña ha guardado algo: si es este apunte, se pone aquí. Nunca se pierde lo escrito en una de las dos. */
    function onRemote(type) {
      if (type !== 'remote' || !id) return;
      const n = S.note(id);
      if (!n) { status.textContent = 'Eliminado en otra pestaña: si sigues escribiendo, se vuelve a guardar'; return; }
      const now = snapOf(n), mine = read();
      if (same(now, base)) return;
      const both = !same(mine, base) && (now.title !== base.title || now.body !== base.body) && (now.title !== mine.title || now.body !== mine.body);
      if (both) {                      // escrito en las dos a la vez: se guardan las dos versiones
        S.saveNote({ subjectId: subjectId, title: (now.title || 'Sin título').slice(0, 180) + ' (otra pestaña)', body: now.body, unitId: now.unitId });
        base = now;
        ui.toast('Has escrito en este apunte en dos pestañas. La otra versión está en un apunte aparte.', { duration: 9000 });
        return;
      }
      if (!same(mine, base)) { base = now; return; }
      base = now;
      const pos = [body.selectionStart, body.selectionEnd];
      title.value = now.title;
      body.value = now.body;
      try { body.setSelectionRange(pos[0], pos[1]); } catch (e) { /* más corto que antes */ }
      unitSel.value = now.unitId || '';
      pinned = now.pinned;
      paintPin();
      countWords();
      status.textContent = 'Actualizado desde otra pestaña';
    }
    const unsubscribe = S.subscribe(onRemote);

    function saveNow() {
      const v = { title: title.value, body: body.value, unitId: unitSel.value || null, pinned: pinned };
      if (!id && !v.title.trim() && !v.body.trim()) return;
      const rec = S.saveNote(Object.assign({ id: id, subjectId: subjectId }, v));
      if (rec) { id = rec.id; base = read(); status.textContent = 'Guardado'; }
    }
    const saveLater = U.debounce(saveNow, 600);
    const typing = function () { status.textContent = 'Guardando…'; countWords(); saveLater(); };
    title.addEventListener('input', typing);
    body.addEventListener('input', typing);
    unitSel.addEventListener('change', function () { saveLater.cancel(); saveNow(); });
    pinBtn.addEventListener('click', function () {
      pinned = !pinned;
      paintPin();
      saveLater.cancel();
      saveNow();
    });
    title.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); body.focus(); } });
    // Si la app pasa a segundo plano (móvil), se guarda ya.
    const onHide = function () { if (document.visibilityState === 'hidden') saveLater.flush(); };
    document.addEventListener('visibilitychange', onHide);
    countWords();

    const more = ui.iconButton('more', 'Más acciones', function (ev) {
      ui.menu(ev.currentTarget, [
        { label: 'Leer a pantalla completa', icon: 'read', disabled: !body.value.trim(), onClick: function () {
          saveLater.flush();
          const target = id;
          m.close(true);
          if (target) openReader(target);
        } },
        { label: 'Descargar como .txt', icon: 'download', onClick: function () {
          saveLater.flush();
          const name = (title.value.trim() || 'apunte').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);
          ui.downloadBlob(new Blob([(title.value ? title.value + '\n\n' : '') + body.value], { type: 'text/plain;charset=utf-8' }), name + '.txt');
        } },
        'sep',
        { label: 'Eliminar apunte', icon: 'trash', danger: true, disabled: !id && !body.value && !title.value, onClick: function () {
          saveLater.cancel();
          const target = id;
          m.close(true);
          if (target) remove(target);
        } }
      ]);
    }, { size: 'sm' });

    const m = ui.modal({
      title: note ? 'Apunte' : 'Nuevo apunte',
      subtitle: subject.name,
      size: 'lg',
      className: 'note-modal',
      headExtra: el('div', { class: 'note-editor__tools' }, [pinBtn, more]),
      body: el('div', { class: 'note-editor' }, [
        title,
        el('div', { class: 'note-editor__meta' }, [unitSel, status, words]),
        body
      ]),
      onClose: function () { saveLater.flush(); unsubscribe(); document.removeEventListener('visibilitychange', onHide); }
    });
    setTimeout(function () { (note ? body : title).focus(); }, 30);
  }

  /* ── Modo lectura ─────────────────────────────────────────
     Pantalla limpia, sin menús, con la letra más grande. Líneas que empiezan
     por «# » son títulos y por «- » o «* », puntos de una lista. */

  const READ_KEY = 'universityOS.readSize';
  const READ_SIZES = [17, 19, 21, 24, 28];
  let reader = null;

  function readSize() {
    let i = 1;
    try { i = Number(localStorage.getItem(READ_KEY)); } catch (e) { /* bloqueado */ }
    return READ_SIZES[i] != null ? i : 1;
  }

  function readBody(text) {
    const out = [];
    let list = null;
    text.split(/\r?\n/).forEach(function (line) {
      const t = line.trim();
      const bullet = /^[-*•]\s+/.test(t);
      if (!bullet) list = null;
      if (!t) return;
      const h = /^(#{1,3})\s+(.*)$/.exec(t);
      if (h) out.push(el(h[1].length === 1 ? 'h2' : 'h3', { text: h[2] }));
      else if (bullet) {
        if (!list) { list = el('ul'); out.push(list); }
        list.appendChild(el('li', { text: t.replace(/^[-*•]\s+/, '') }));
      } else out.push(el('p', { text: line }));
    });
    return out;
  }

  function closeReader() {
    if (!reader) return;
    reader.remove();
    reader = null;
    document.body.classList.remove('has-reader');
  }

  function openReader(noteId) {
    const n = S.note(noteId);
    if (!n) return;
    closeReader();
    const s = S.subject(n.subjectId);
    let size = readSize();
    const article = el('article', { class: 'reader__text', style: { '--read-fs': READ_SIZES[size] + 'px' } }, [
      el('p', { class: 'reader__eyebrow', text: s ? s.name : '' }),
      el('h1', { class: 'reader__title', text: n.title || 'Sin título' })
    ].concat(readBody(n.body)));
    const setSize = function (d) {
      size = Math.max(0, Math.min(READ_SIZES.length - 1, size + d));
      article.style.setProperty('--read-fs', READ_SIZES[size] + 'px');
      try { localStorage.setItem(READ_KEY, String(size)); } catch (e) { /* bloqueado */ }
    };
    reader = el('div', { class: 'reader', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Leer: ' + (n.title || 'apunte') }, [
      el('div', { class: 'reader__bar' }, [
        ui.button('A−', { size: 'sm', kind: 'ghost', title: 'Letra más pequeña', onClick: function () { setSize(-1); } }),
        ui.button('A+', { size: 'sm', kind: 'ghost', title: 'Letra más grande', onClick: function () { setSize(1); } }),
        el('span', { class: 'reader__spacer' }),
        ui.button('Editar', { size: 'sm', kind: 'ghost', icon: 'edit', onClick: function () { closeReader(); openEditor(noteId); } }),
        ui.iconButton('x', 'Cerrar (Esc)', closeReader, { size: 'sm' })
      ]),
      el('div', { class: 'reader__scroll', tabindex: '-1' }, article)
    ]);
    document.body.appendChild(reader);
    document.body.classList.add('has-reader');
    reader.querySelector('.reader__scroll').focus();
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && reader && !ui.topModal()) { ev.stopPropagation(); closeReader(); }
  }, true);
  window.addEventListener('hashchange', closeReader);

  /* ── Vista ───────────────────────────────────────────────── */

  /** Fila compacta (ficha del tema). */
  function row(n) {
    return el('div', { class: 'drow drow--compact' }, [
      el('span', { class: 'ficon ficon--note' }, I.get('pen', 16)),
      el('button', { type: 'button', class: 'drow__main', on: { click: function () { openEditor(n.id); } } }, [
        el('span', { class: 'drow__name', text: n.title || excerpt(n.body, 60) || 'Sin título' }),
        el('span', { class: 'drow__meta', text: 'Editado ' + U.relTime(n.updatedAt) })
      ])
    ]);
  }

  function noteCard(n, units) {
    const unit = n.unitId ? units.find(function (u) { return u.id === n.unitId; }) : null;
    return el('article', { class: 'ncard' + (n.pinned ? ' is-pinned' : '') }, [
      el('button', { type: 'button', class: 'ncard__open', 'data-focus-key': 'note-' + n.id, on: { click: function () { openEditor(n.id); } } }, [
        el('h3', { class: 'ncard__title' }, [n.pinned ? I.get('pin', 13) : null, el('span', { text: n.title || 'Sin título' })]),
        el('p', { class: 'ncard__text', text: excerpt(n.body, 220) || 'Vacío' })
      ]),
      el('div', { class: 'ncard__foot' }, [
        unit ? el('span', { class: 'ncard__unit', text: unit.title }) : el('span', { class: 'ncard__unit is-muted', text: 'Sin tema' }),
        UOS.feature.repeat.badge(n.subjectId, n.id),
        el('span', { class: 'ncard__date', text: U.relTime(n.updatedAt) }),
        n.body.trim() ? ui.iconButton('read', 'Leer a pantalla completa', function () { openReader(n.id); }, { size: 'sm' }) : null,
        ui.iconButton('more', 'Más acciones', function (ev) {
          ui.menu(ev.currentTarget, [
            { label: 'Leer a pantalla completa', icon: 'read', disabled: !n.body.trim(), onClick: function () { openReader(n.id); } },
            { label: n.pinned ? 'Desfijar' : 'Fijar arriba', icon: 'pin', onClick: function () { togglePin(n.id); } },
            UOS.feature.repeat.menuItem(n.subjectId, n.id),
            'sep',
            { label: 'Eliminar', icon: 'trash', danger: true, onClick: function () { remove(n.id); } }
          ]);
        }, { size: 'sm' })
      ])
    ]);
  }

  function renderTab(s) {
    const st = f(s.id);
    const all = S.notes(s.id);
    const units = S.units(s.id);
    if (st.unit && st.unit !== '_none' && !units.some(function (u) { return u.id === st.unit; })) st.unit = '';
    const q = U.norm(st.q);
    const list = all.filter(function (n) {
      if (st.unit === '_none' ? n.unitId : st.unit && n.unitId !== st.unit) return false;
      return !q || U.norm(n.title + ' ' + n.body).indexOf(q) > -1;
    });
    const newNote = function () { openEditor(null, { subjectId: s.id, unitId: st.unit && st.unit !== '_none' ? st.unit : null }); };

    if (!all.length) {
      return el('div', { class: 'card card--list' }, ui.empty({
        icon: 'pen', title: 'Tus apuntes de ' + s.name,
        text: 'Resúmenes, dudas para tutoría, fórmulas… Se guardan solos mientras escribes.',
        actions: [ui.button('Nuevo apunte', { kind: 'primary', icon: 'plus', onClick: newNote })]
      }));
    }

    const search = el('input', { class: 'input input--search', type: 'search', placeholder: 'Buscar en los apuntes', value: st.q, 'aria-label': 'Buscar apuntes', 'data-focus-key': 'note-search' });
    search.addEventListener('input', function () { st.q = search.value; UOS.router.refresh(); });
    const unitSel = el('select', { class: 'input select', 'aria-label': 'Filtrar por tema' },
      [el('option', { value: '', text: 'Todos los temas' }), el('option', { value: '_none', text: 'Sin tema' })]
        .concat(units.map(function (u, i) { return el('option', { value: u.id, text: (i + 1) + '. ' + u.title }); })));
    unitSel.value = st.unit;
    unitSel.addEventListener('change', function () { st.unit = unitSel.value; UOS.router.refresh(); });

    return el('div', { class: 'stack' }, [
      el('div', { class: 'toolbar' }, [
        search, units.length ? unitSel : null, el('span', { class: 'toolbar__spacer' }),
        ui.button('Nuevo apunte', { kind: 'primary', icon: 'plus', onClick: newNote })
      ]),
      list.length
        ? el('div', { class: 'ncard-grid' }, list.map(function (n) { return noteCard(n, units); }))
        : ui.empty({ compact: true, icon: 'search', title: 'Ningún apunte coincide con el filtro' })
    ]);
  }

  UOS.feature.notes = { renderTab, openEditor, row, remove, openReader };
})();
