/* University OS — temas y unidades de una asignatura: alta rápida (varias
   líneas a la vez), estado declarado por el usuario, orden y ficha del tema. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  function setStatus(id, status) { S.setUnitStatus(id, status); }

  function removeUnit(id) {
    const snap = S.deleteUnit(id);
    if (snap) {
      ui.toast('Tema «' + snap.unit.title + '» eliminado', {
        action: { label: 'Deshacer', onClick: function () { S.restoreUnit(snap); } }
      });
    }
  }

  function autosize(t) {
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 240) + 'px';
  }

  /** Campo de alta: Intro añade; pegar varias líneas crea un tema por línea. */
  function addBox(s) {
    const area = el('textarea', {
      class: 'add-units__input', rows: 1, 'data-focus-key': 'add-units-' + s.id,
      placeholder: 'Añadir tema… (pega el índice de la guía docente: una línea = un tema)',
      'aria-label': 'Nuevo tema'
    });
    function commit() {
      const lines = area.value.split(/\r?\n/);
      const recs = S.addUnits(s.id, lines);
      area.value = '';
      autosize(area);
      if (recs.length > 1) ui.toast(recs.length + ' temas añadidos', { type: 'success' });
    }
    area.addEventListener('input', function () { autosize(area); });
    area.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); commit(); }
    });
    return el('div', { class: 'add-units' }, [
      el('span', { class: 'add-units__icon' }, I.get('plus', 16)),
      area,
      el('button', { type: 'button', class: 'btn btn--secondary btn--sm', on: { click: commit } }, el('span', { text: 'Añadir' }))
    ]);
  }

  function unitRow(u, i, list, s, ctx) {
    const nDocs = ctx.docs[u.id] || 0;
    const nNotes = ctx.notes[u.id] || 0;
    const nWrong = u.mistakes.filter(function (m) { return !m.resolved; }).length;
    const exams = ctx.exams.filter(function (a) { return a.unitIds.indexOf(u.id) > -1; });
    return el('div', { class: 'urow urow--' + u.status + (s.reuse[u.id] === 'old' ? ' is-old' : '') }, [
      ui.statusButton(u, function (st) { setStatus(u.id, st); }),
      el('span', { class: 'urow__num', text: String(i + 1) }),
      el('button', {
        type: 'button', class: 'urow__title', 'data-focus-key': 'unit-' + u.id,
        on: { click: function () { openSheet(u.id); } }
      }, el('span', { text: u.title })),
      el('span', { class: 'urow__meta' }, [
        UOS.feature.repeat.badge(s.id, u.id),
        u.tags.map(function (id) { const t = U.byId(U.UNIT_TAGS, id); return ui.badge(t.name, t.tone); }),
        exams.slice(0, 2).map(function (a) {
          return el('span', { class: 'badge badge--accent', title: a.title + (a.date ? ' · ' + U.fmtDate(a.date) : ''),
            text: (a.title || U.nameOf(U.ASSESSMENT_TYPES, a.type)) + (a.date ? ' · ' + U.relDay(a.date).toLowerCase() : '') });
        }),
        nDocs ? el('span', { class: 'urow__count', title: U.plural(nDocs, 'documento', 'documentos') }, [I.get('file', 13), el('span', { text: String(nDocs) })]) : null,
        nNotes ? el('span', { class: 'urow__count', title: U.plural(nNotes, 'apunte', 'apuntes') }, [I.get('pen', 13), el('span', { text: String(nNotes) })]) : null,
        nWrong ? el('span', { class: 'urow__count urow__count--warn', title: U.plural(nWrong, 'error sin resolver', 'errores sin resolver') }, [I.get('alert', 13), el('span', { text: String(nWrong) })]) : null,
        confChip(u)
      ]),
      el('span', { class: 'urow__actions' }, [
        ui.iconButton('arrowUp', 'Subir', function () { S.moveUnit(u.id, -1); }, { size: 'sm', disabled: i === 0, className: 'hide-touch', focusKey: 'up-' + u.id }),
        ui.iconButton('arrowDown', 'Bajar', function () { S.moveUnit(u.id, 1); }, { size: 'sm', disabled: i === list.length - 1, className: 'hide-touch', focusKey: 'down-' + u.id }),
        ui.iconButton('more', 'Más acciones', function (ev) {
          ui.menu(ev.currentTarget, [
            { label: 'Abrir ficha del tema', icon: 'eye', onClick: function () { openSheet(u.id); } },
            UOS.feature.repeat.menuItem(s.id, u.id),
            { label: 'Subir documento a este tema', icon: 'upload', onClick: function () { UOS.feature.documents.upload(s.id, { unitId: u.id }); } },
            { label: 'Nuevo apunte de este tema', icon: 'pen', onClick: function () { UOS.feature.notes.openEditor(null, { subjectId: s.id, unitId: u.id }); } },
            'sep',
            { label: 'Mover arriba', icon: 'arrowUp', disabled: i === 0, onClick: function () { S.moveUnit(u.id, -1); } },
            { label: 'Mover abajo', icon: 'arrowDown', disabled: i === list.length - 1, onClick: function () { S.moveUnit(u.id, 1); } },
            'sep',
            { label: 'Eliminar tema', icon: 'trash', danger: true, onClick: function () { removeUnit(u.id); } }
          ]);
        }, { size: 'sm' })
      ])
    ]);
  }

  const tagFilter = {};      // por asignatura: la etiqueta por la que se filtra (solo en memoria)

  function renderTab(s) {
    const list = S.units(s.id);
    const c = C.subjectProgress(s.id);
    const nOld = list.length - c.total;      // del curso pasado y ya no valen: no cuentan
    // Recuentos de una pasada, para no recorrer documentos y apuntes por cada fila.
    const ctx = { docs: {}, notes: {}, exams: C.upcoming({ subjectId: s.id, group: 'exam' }) };
    S.documents(s.id).forEach(function (d) { if (d.unitId) ctx.docs[d.unitId] = (ctx.docs[d.unitId] || 0) + 1; });
    S.notes(s.id).forEach(function (n) { if (n.unitId) ctx.notes[n.unitId] = (ctx.notes[n.unitId] || 0) + 1; });

    const summary = list.length ? el('div', { class: 'units-summary' }, [
      el('div', { class: 'units-summary__text' }, [
        el('strong', { text: c.done + ' de ' + c.total }),
        el('span', { text: ' temas estudiados o repasados' }),
        el('span', { class: 'muted', text: (c.total ? ' · ' + U.pct(c.pct) : '') + (nOld ? ' · ' + nOld + (nOld === 1 ? ' ya no vale' : ' ya no valen') : '') })
      ]),
      ui.progressBar(c),
      UOS.feature.subjects.statusLegend(c)
    ]) : null;

    const usedTags = U.UNIT_TAGS.filter(function (t) { return list.some(function (u) { return u.tags.indexOf(t.id) > -1; }); });
    if (tagFilter[s.id] && !usedTags.some(function (t) { return t.id === tagFilter[s.id]; })) delete tagFilter[s.id];
    const tf = tagFilter[s.id] || '';
    const filterBar = usedTags.length ? el('div', { class: 'tagfilter', role: 'tablist', 'aria-label': 'Filtrar por etiqueta' }, [
      I.get('tag', 14),
      [{ id: '', name: 'Todos' }].concat(usedTags).map(function (t) {
        const n = t.id ? list.filter(function (u) { return u.tags.indexOf(t.id) > -1; }).length : list.length;
        return el('button', {
          type: 'button', role: 'tab', class: 'tagfilter__btn' + (tf === t.id ? ' is-on' : ''), 'aria-selected': String(tf === t.id), 'data-focus-key': 'tag-' + (t.id || 'all'),
          on: { click: function () { if (t.id) tagFilter[s.id] = t.id; else delete tagFilter[s.id]; UOS.router.refresh(); } }
        }, [el('span', { text: t.name }), el('span', { class: 'seg__count', text: String(n) })]);
      })
    ].flat()) : null;
    const rowsShown = list.map(function (u, i) { return tf && u.tags.indexOf(tf) < 0 ? null : unitRow(u, i, list, s, ctx); });

    const body = list.length
      ? el('div', { class: 'card card--list' }, [
        filterBar,
        el('div', { class: 'urows' }, rowsShown),
        addBox(s)
      ])
      : el('div', { class: 'card card--list' }, [
        ui.empty({
          icon: 'list', title: 'Añade el temario',
          text: 'Escribe un tema y pulsa Intro, o pega el índice entero de la guía docente: cada línea será un tema. ' +
            'Después marca cada uno según lo vayas estudiando.'
        }),
        addBox(s)
      ]);

    return el('div', { class: 'stack' }, [
      summary,
      body,
      list.length ? el('p', { class: 'hint' }, [I.get('info', 14), el('span', {
        text: 'Pulsa el círculo de cada tema para marcar su estado. El progreso solo cuenta lo que tú marcas.'
      })]) : null
    ]);
  }

  /* ── Autoevaluación y errores ────────────────────────────── */

  function confChip(u) {
    if (!u.confidence) return null;
    return el('span', { class: 'conf-chip conf--' + u.confidence, title: 'Tu confianza: ' + U.nameOf(U.CONF_LEVELS, u.confidence), text: u.confidence + '/5' });
  }

  /** El valor anterior distinto del actual, para decir «antes: 2». */
  function prevConfidence(u) {
    for (let i = u.confidenceLog.length - 2; i >= 0; i--) if (u.confidenceLog[i].v !== u.confidence) return u.confidenceLog[i];
    return null;
  }

  function confBlock(u) {
    const picker = el('div', { class: 'conf-picker', role: 'radiogroup', 'aria-label': 'Cómo de seguro te sientes con este tema' },
      U.CONF_LEVELS.map(function (c) {
        const on = u.confidence === c.id;
        return el('button', {
          type: 'button', class: 'conf-picker__btn conf--' + c.id + (on ? ' is-on' : ''), role: 'radio', 'aria-checked': String(on),
          title: on ? 'Pulsa otra vez para quitarla' : c.name, 'data-focus-key': 'conf-' + c.id,
          on: { click: function () { S.setUnitConfidence(u.id, on ? null : c.id); } }
        }, [el('strong', { text: String(c.id) }), el('span', { text: c.name })]);
      }));
    const prev = prevConfidence(u);
    return el('div', null, [
      picker,
      el('p', { class: 'muted small', text: u.confidence
        ? 'Puesta ' + U.relTime(u.confidenceAt) + (prev ? ' · antes: ' + prev.v + ' de 5 (' + U.relTime(prev.at) + ')' : '') + '. Pulsa otra vez para quitarla.'
        : 'Sin autoevaluar. Solo tú sabes cómo lo llevas: la app no lo deduce de nada.' })
    ]);
  }

  function mistakeRow(u, m) {
    return el('div', { class: 'mrow' + (m.resolved ? ' is-resolved' : '') }, [
      el('button', {
        type: 'button', class: 'mrow__check', 'aria-pressed': String(m.resolved), 'data-focus-key': 'm-' + m.id,
        title: m.resolved ? 'Marcar como sin resolver' : 'Marcar como resuelto (ya te sale)',
        on: { click: function () { S.saveMistake(u.id, { id: m.id, resolved: !m.resolved }); } }
      }, I.get(m.resolved ? 'check' : 'alert', 15)),
      el('button', { type: 'button', class: 'mrow__main', on: { click: function () { openMistake(u.id, m.id); } } }, [
        el('span', { class: 'mrow__text', text: m.text }),
        m.fix ? el('span', { class: 'mrow__fix' }, [el('strong', { text: 'Cómo se hace: ' }), m.fix]) : null,
        el('span', { class: 'mrow__meta', text: (m.source ? m.source + ' · ' : '') + 'apuntado ' + U.relTime(m.at) +
          (m.resolved && m.resolvedAt ? ' · resuelto ' + U.relTime(m.resolvedAt) : '') })
      ])
    ]);
  }

  /** Apuntar o cambiar un error. Sin tema (desde Rendimiento) pide asignatura y tema. */
  function openMistake(unitId, mid, o) {
    o = o || {};
    const u0 = unitId ? S.unit(unitId) : null;
    const m0 = u0 && mid ? u0.mistakes.find(function (x) { return x.id === mid; }) : null;
    const fields = [], values = m0 ? Object.assign({}, m0) : {};
    const unitOpts = function (sid) { return S.units(sid).map(function (u, i) { return { id: u.id, name: (i + 1) + '. ' + u.title }; }); };
    if (!u0) {
      const subs = S.subjects({ archived: false }).filter(function (s) { return S.units(s.id).length; });
      if (!subs.length) { ui.toast('Añade el temario de tus asignaturas: los errores se apuntan en su tema.'); return; }
      const sid0 = subs.some(function (s) { return s.id === o.subjectId; }) ? o.subjectId : subs[0].id;
      fields.push(
        { name: 'subjectId', label: 'Asignatura', type: 'select', width: 'half', options: subs.map(function (s) { return { id: s.id, name: s.name }; }) },
        { name: 'unitId', label: 'Tema', type: 'select', width: 'half', options: unitOpts(sid0) });
      values.subjectId = sid0;
      values.unitId = unitOpts(sid0)[0].id;
    }
    fields.push(
      { name: 'text', label: 'Qué fallaste', type: 'textarea', rows: 3, maxlength: 500, required: true, autofocus: true,
        placeholder: 'Ej. Confundí la regla de la cadena con la del producto' },
      { name: 'fix', label: 'Cómo se hace bien', type: 'textarea', rows: 3, maxlength: 1000, hint: 'Opcional. Lo que tienes que recordar la próxima vez.' },
      { name: 'source', label: 'Dónde', maxlength: 120, placeholder: 'Ej. Examen de junio de 2024, ejercicio 3' });
    if (m0) fields.push({ name: 'resolved', label: 'Estado', type: 'toggle', toggleLabel: 'Ya me sale: resuelto' });

    const f = ui.form(fields, values, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v, api) { if (name === 'subjectId') { const opts = unitOpts(v.subjectId); api.setOptions('unitId', opts, opts[0] ? opts[0].id : ''); } }
    });
    function save() {
      if (!f.validate()) return false;
      const v = f.get();
      const target = u0 ? u0.id : v.unitId;
      const r = S.saveMistake(target, { id: m0 ? m0.id : null, text: v.text, fix: v.fix || '', source: v.source || '', resolved: m0 ? !!v.resolved : false });
      if (!r) { ui.toast('No se ha podido guardar: un tema admite hasta 100 errores.', { type: 'error' }); return false; }
      ui.toast(m0 ? 'Error actualizado' : 'Error apuntado en «' + S.unit(target).title + '»', { type: 'success' });
      return true;
    }
    const m = ui.modal({
      title: m0 ? 'Error apuntado' : 'Apuntar un error', subtitle: u0 ? u0.title : 'Lo que fallaste en un ejercicio o un examen de práctica', size: 'sm',
      body: f.node, beforeClose: UOS.feature.subjects.discardGuard(f),
      actions: [
        m0 ? { label: 'Eliminar', kind: 'danger-ghost', icon: 'trash', onClick: function () {
          const d = S.deleteMistake(u0.id, m0.id);
          if (d) ui.toast('Error eliminado', { action: { label: 'Deshacer', onClick: function () { S.saveMistake(u0.id, d); } } });
          m.close(true);
          return false;
        } } : null,
        { spacer: true }, { label: 'Cancelar', kind: 'ghost' },
        { label: m0 ? 'Guardar' : 'Apuntar', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  /* ── Ficha del tema ──────────────────────────────────────── */

  function openSheet(unitId) {
    const u0 = S.unit(unitId);
    if (!u0) return;
    const s0 = S.subject(u0.subjectId);
    ui.modal({
      title: 'Ficha del tema',
      subtitle: s0 ? s0.name : '',
      size: 'md',
      live: true,
      body: function (api) {
        const u = S.unit(unitId);
        if (!u) { setTimeout(function () { api.close(true); }, 0); return el('p', { class: 'muted', text: 'Este tema ya no existe.' }); }
        const s = S.subject(u.subjectId);
        const list = S.units(s.id);
        const idx = list.findIndex(function (x) { return x.id === u.id; });
        const docs = S.documents(s.id).filter(function (d) { return d.unitId === u.id; });
        const notes = S.notes(s.id).filter(function (n) { return n.unitId === u.id; });
        const assessments = S.assessments(s.id).filter(function (a) {
          return a.unitIds.indexOf(u.id) > -1 || !a.unitIds.length;
        });

        const title = el('input', {
          class: 'input input--title', value: u.title, maxlength: 200, 'aria-label': 'Título del tema',
          'data-focus-key': 'sheet-title'
        });
        const saveTitle = function () {
          const t = title.value.trim();
          if (t && t !== u.title) S.saveUnit({ id: u.id, title: t });
          else title.value = u.title;
        };
        title.addEventListener('blur', saveTitle);
        title.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') { ev.preventDefault(); title.blur(); }
          if (ev.key === 'Escape') saveTitle();     // Esc cierra la ficha: que no se pierda lo escrito
        });

        const statuses = el('div', { class: 'status-picker', role: 'radiogroup', 'aria-label': 'Estado del tema' },
          U.UNIT_STATUS.map(function (st) {
            const on = st.id === u.status;
            return el('button', {
              type: 'button', class: 'status-picker__btn status-btn--' + st.id + (on ? ' is-on' : ''),
              role: 'radio', 'aria-checked': String(on), 'data-focus-key': 'st-' + st.id,
              on: { click: function () { setStatus(u.id, st.id); } }
            }, [I.status(st.id, 16), el('span', { text: st.name })]);
          }));

        const section = function (titleText, count, action, content) {
          return el('section', { class: 'sheet-section' }, [
            el('div', { class: 'sheet-section__head' }, [
              el('h3', { text: titleText }), el('span', { class: 'muted', text: String(count) }), action
            ]),
            content
          ]);
        };

        const study = UOS.feature.study.unitBlock(u);
        const openM = u.mistakes.filter(function (x) { return !x.resolved; });
        const doneM = u.mistakes.filter(function (x) { return x.resolved; });
        const rev = C.reviewInfo(u);
        return el('div', { class: 'unit-sheet' }, [
          el('p', { class: 'unit-sheet__pos', text: 'Tema ' + (idx + 1) + ' de ' + list.length }),
          title,
          statuses,
          el('div', { class: 'tagpick', role: 'group', 'aria-label': 'Etiquetas' }, [I.get('tag', 14)].concat(U.UNIT_TAGS.map(function (t) {
            const on = u.tags.indexOf(t.id) > -1;
            return el('button', {
              type: 'button', class: 'tagpick__btn tagpick__btn--' + t.tone + (on ? ' is-on' : ''), 'aria-pressed': String(on), 'data-focus-key': 'tagp-' + t.id,
              on: { click: function () { S.saveUnit({ id: u.id, tags: on ? u.tags.filter(function (x) { return x !== t.id; }) : u.tags.concat([t.id]) }); } }
            }, [on ? I.get('check', 12) : null, el('span', { text: t.name })]);
          }))),
          u.statusAt ? el('p', { class: 'muted small', text: 'Estado cambiado ' + U.relTime(u.statusAt) + ' (' + U.fmtStamp(u.statusAt) + ')' +
            (rev ? ' · próximo repaso: ' + U.relDay(rev.due).toLowerCase() : '') }) : null,

          section('¿Cómo lo llevas?', u.confidence ? u.confidence + ' de 5' : '', null, confBlock(u)),

          section('Errores', openM.length ? openM.length + ' sin resolver' : (u.mistakes.length ? 'todos resueltos' : ''),
            ui.button('Apuntar', { icon: 'plus', size: 'sm', kind: 'ghost', onClick: function () { openMistake(u.id); } }),
            u.mistakes.length ? el('div', { class: 'rows rows--tight' }, openM.concat(doneM).map(function (x) { return mistakeRow(u, x); }))
              : el('p', { class: 'muted small', text: 'Apunta lo que fallas en ejercicios o exámenes de práctica y márcalo como resuelto cuando ya te salga.' })),

          section('Tiempo de estudio', study.count, study.action, study.content),

          section('Documentos', docs.length,
            ui.button('Subir', { icon: 'upload', size: 'sm', kind: 'ghost', onClick: function () { UOS.feature.documents.upload(s.id, { unitId: u.id }); } }),
            docs.length ? el('div', { class: 'rows rows--tight' }, docs.map(function (d) { return UOS.feature.documents.row(d, { compact: true }); }))
              : el('p', { class: 'muted small', text: 'Sin documentos de este tema.' })),

          section('Apuntes', notes.length,
            ui.button('Nuevo', { icon: 'plus', size: 'sm', kind: 'ghost', onClick: function () { UOS.feature.notes.openEditor(null, { subjectId: s.id, unitId: u.id }); } }),
            notes.length ? el('div', { class: 'rows rows--tight' }, notes.map(function (n) { return UOS.feature.notes.row(n); }))
              : el('p', { class: 'muted small', text: 'Sin apuntes de este tema.' })),

          section('Evaluaciones en las que entra', assessments.length, null,
            assessments.length ? el('div', { class: 'rows rows--tight' }, assessments.map(function (a) { return UOS.feature.assessments.row(a, { compact: true }); }))
              : el('p', { class: 'muted small', text: 'Ninguna evaluación lo incluye todavía.' })),

          el('div', { class: 'unit-sheet__foot' }, [
            ui.button('Eliminar tema', { icon: 'trash', kind: 'danger-ghost', size: 'sm', onClick: function () { api.close(true); removeUnit(u.id); } })
          ])
        ]);
      }
    });
  }

  UOS.feature.topics = { renderTab, openSheet, removeUnit, openMistake, confChip };
})();
