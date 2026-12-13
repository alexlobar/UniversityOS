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
    const exams = ctx.exams.filter(function (a) { return a.unitIds.indexOf(u.id) > -1; });
    return el('div', { class: 'urow urow--' + u.status }, [
      ui.statusButton(u, function (st) { setStatus(u.id, st); }),
      el('span', { class: 'urow__num', text: String(i + 1) }),
      el('button', {
        type: 'button', class: 'urow__title', 'data-focus-key': 'unit-' + u.id,
        on: { click: function () { openSheet(u.id); } }
      }, el('span', { text: u.title })),
      el('span', { class: 'urow__meta' }, [
        exams.slice(0, 2).map(function (a) {
          return el('span', { class: 'badge badge--accent', title: a.title + (a.date ? ' · ' + U.fmtDate(a.date) : ''),
            text: (a.title || U.nameOf(U.ASSESSMENT_TYPES, a.type)) + (a.date ? ' · ' + U.relDay(a.date).toLowerCase() : '') });
        }),
        nDocs ? el('span', { class: 'urow__count', title: U.plural(nDocs, 'documento', 'documentos') }, [I.get('file', 13), el('span', { text: String(nDocs) })]) : null,
        nNotes ? el('span', { class: 'urow__count', title: U.plural(nNotes, 'apunte', 'apuntes') }, [I.get('pen', 13), el('span', { text: String(nNotes) })]) : null
      ]),
      el('span', { class: 'urow__actions' }, [
        ui.iconButton('arrowUp', 'Subir', function () { S.moveUnit(u.id, -1); }, { size: 'sm', disabled: i === 0, className: 'hide-touch', focusKey: 'up-' + u.id }),
        ui.iconButton('arrowDown', 'Bajar', function () { S.moveUnit(u.id, 1); }, { size: 'sm', disabled: i === list.length - 1, className: 'hide-touch', focusKey: 'down-' + u.id }),
        ui.iconButton('more', 'Más acciones', function (ev) {
          ui.menu(ev.currentTarget, [
            { label: 'Abrir ficha del tema', icon: 'eye', onClick: function () { openSheet(u.id); } },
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

  function renderTab(s) {
    const list = S.units(s.id);
    const c = C.unitCounts(list);
    // Recuentos de una pasada, para no recorrer documentos y apuntes por cada fila.
    const ctx = { docs: {}, notes: {}, exams: C.upcoming({ subjectId: s.id, group: 'exam' }) };
    S.documents(s.id).forEach(function (d) { if (d.unitId) ctx.docs[d.unitId] = (ctx.docs[d.unitId] || 0) + 1; });
    S.notes(s.id).forEach(function (n) { if (n.unitId) ctx.notes[n.unitId] = (ctx.notes[n.unitId] || 0) + 1; });

    const summary = list.length ? el('div', { class: 'units-summary' }, [
      el('div', { class: 'units-summary__text' }, [
        el('strong', { text: c.done + ' de ' + c.total }),
        el('span', { text: ' temas estudiados o repasados' }),
        el('span', { class: 'muted', text: ' · ' + U.pct(c.pct) })
      ]),
      ui.progressBar(c),
      UOS.feature.subjects.statusLegend(c)
    ]) : null;

    const body = list.length
      ? el('div', { class: 'card card--list' }, [
        el('div', { class: 'urows' }, list.map(function (u, i) { return unitRow(u, i, list, s, ctx); })),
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
        return el('div', { class: 'unit-sheet' }, [
          el('p', { class: 'unit-sheet__pos', text: 'Tema ' + (idx + 1) + ' de ' + list.length }),
          title,
          statuses,
          u.statusAt ? el('p', { class: 'muted small', text: 'Estado cambiado ' + U.relTime(u.statusAt) + ' (' + U.fmtStamp(u.statusAt) + ')' }) : null,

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

  UOS.feature.topics = { renderTab, openSheet, removeUnit };
})();
