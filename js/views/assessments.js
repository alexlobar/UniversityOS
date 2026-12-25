/* University OS — evaluaciones: exámenes, parciales, entregas, prácticas…
   Vinculadas a su asignatura y a los temas que entran. La nota la pone el
   usuario; la app solo la normaliza para las medias. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const viewState = { filter: 'all', showDone: false };
  const tabState = {};                      // por asignatura: { showDone }

  /* ── Acciones ────────────────────────────────────────────── */

  function openForm(id, defaults) {
    const a = id ? S.assessment(id) : null;
    const d = defaults || {};
    let subjects = S.subjects({ archived: false });
    if (a && !subjects.some(function (s) { return s.id === a.subjectId; })) subjects = subjects.concat([S.subject(a.subjectId)]);
    if (d.subjectId && !subjects.some(function (s) { return s.id === d.subjectId; })) {
      const ds = S.subject(d.subjectId);
      if (ds) subjects = subjects.concat([ds]);
    }
    if (!subjects.length) {
      ui.toast('Primero crea una asignatura', { action: { label: 'Crear', onClick: function () { UOS.feature.subjects.openForm(); } } });
      return;
    }
    const sid0 = a ? a.subjectId : (d.subjectId || subjects[0].id);
    const unitOpts = function (sid) { return S.units(sid).map(function (u, i) { return { id: u.id, name: (i + 1) + '. ' + u.title }; }); };
    // Bloques del sistema de evaluación de la asignatura (pestaña Notas).
    const compOpts = function (sid) {
      const s = S.subject(sid);
      return [{ id: '', name: 'Sin bloque (no cuenta en la nota)' }].concat((s ? s.evaluation : []).map(function (c) {
        return { id: c.id, name: c.name + (c.weight != null ? ' · ' + U.fmtNum(c.weight) + ' %' : '') };
      }));
    };
    const hasScheme = function (sid) { const s = S.subject(sid); return !!s && s.evaluation.length > 0; };

    const values = a
      ? Object.assign({}, a, { componentId: a.componentId || '', mode: a.group ? 'group' : 'solo', members: a.members.join('\n') })
      : { type: d.type || 'exam', subjectId: sid0, date: d.date || '', maxGrade: 10, status: 'pending', unitIds: [], componentId: '', mode: 'solo', members: '' };
    const form = ui.form([
      { name: 'type', label: 'Tipo', type: 'select', options: U.ASSESSMENT_TYPES, width: 'third' },
      { name: 'subjectId', label: 'Asignatura', type: 'select', options: subjects.map(function (s) { return { id: s.id, name: s.name }; }), width: 'twothird' },
      { name: 'title', label: 'Título', placeholder: 'Ej. Parcial de los temas 1 a 4 (si lo dejas vacío, se usa el tipo)', maxlength: 200, autofocus: true },
      { name: 'date', label: 'Fecha', type: 'date', width: 'third', hint: 'Puedes dejarla vacía si aún no se sabe.' },
      { name: 'time', label: 'Hora', type: 'time', width: 'third' },
      { name: 'weight', label: 'Peso en la nota (%)', type: 'number', min: 0, max: 100, step: 0.5, width: 'third', inputmode: 'decimal' },
      { name: 'componentId', label: 'Bloque de la guía', type: 'select', options: compOpts(sid0),
        hint: 'Para la nota de la pestaña Notas. Si el bloque tiene varias evaluaciones y todas llevan peso, el del bloque se reparte en esa proporción; si no, a partes iguales.' },
      { name: 'mode', label: 'Se hace', type: 'segmented', options: [{ id: 'solo', name: 'Individual' }, { id: 'group', name: 'En grupo' }] },
      { name: 'members', label: 'Integrantes del grupo', type: 'textarea', rows: 3, maxlength: 800, placeholder: 'Uno por línea', hint: 'Opcional. Uno por línea (hasta 12).' },
      { name: 'place', label: 'Lugar o forma de entrega', placeholder: 'Ej. Aula 3.2 · Campus virtual', maxlength: 160 },
      { name: 'unitIds', label: 'Temas que entran', type: 'checklist', options: unitOpts(sid0),
        hint: 'Si no marcas ninguno, cuenta todo el temario.', empty: 'Esta asignatura aún no tiene temas: contará todo el temario cuando los añadas.' },
      { type: 'heading', label: 'Resultado' },
      { name: 'status', label: 'Estado', type: 'segmented', options: [{ id: 'pending', name: 'Pendiente' }, { id: 'done', name: 'Hecha' }], width: 'third' },
      { name: 'grade', label: 'Nota obtenida', type: 'number', min: 0, max: 1000, step: 0.01, width: 'third', inputmode: 'decimal',
        validate: function (v, all) { return v != null && all.maxGrade != null && v > all.maxGrade ? 'No puede ser mayor que la nota máxima.' : ''; } },
      { name: 'maxGrade', label: 'Sobre', type: 'number', min: 1, max: 1000, step: 0.5, width: 'third', inputmode: 'decimal' },
      a && a.gradeLog.length ? { type: 'heading', label: 'Notas anteriores',
        hint: a.gradeLog.slice().reverse().map(function (h) { return U.fmtNum(h.g, 2) + (h.max !== 10 ? ' de ' + U.fmtNum(h.max) : '') + ' (cambiada ' + U.fmtStamp(h.at) + ')'; }).join(' · ') } : null,
      { name: 'notes', label: 'Notas', type: 'textarea', rows: 2, maxlength: 4000, placeholder: 'Qué entra exactamente, material permitido, criterios…' }
    ], values, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v, api) {
        if (name === 'subjectId') {
          api.setOptions('unitIds', unitOpts(v.subjectId), []);
          api.setOptions('componentId', compOpts(v.subjectId), '');
        }
        syncFields(api.get());
        // Poner nota implica que ya está hecha.
        if (name === 'grade' && v.grade != null && v.status !== 'done') {
          const on = api.field('status').querySelector('input[value="done"]');
          if (on) on.checked = true;
        }
      }
    });

    // Bloque: solo si la asignatura tiene sistema de evaluación. Grupo: solo en trabajos, entregas y prácticas.
    function syncFields(v) {
      form.show('componentId', hasScheme(v.subjectId));
      form.show('mode', !isExamType(v.type));
      form.show('members', !isExamType(v.type) && v.mode === 'group');
    }
    syncFields(form.get());

    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      if (v.grade != null) v.status = 'done';
      v.title = v.title || U.nameOf(U.ASSESSMENT_TYPES, v.type);
      v.group = !isExamType(v.type) && v.mode === 'group';
      v.members = v.group ? v.members.split(/\r?\n|,/) : [];
      v.componentId = hasScheme(v.subjectId) ? v.componentId || null : null;
      delete v.mode;
      const rec = S.saveAssessment(Object.assign({ id: a ? a.id : null }, v));
      if (rec) ui.toast(a ? 'Evaluación actualizada' : 'Evaluación añadida', { type: 'success' });
      return !!rec;
    }

    const m = ui.modal({
      title: a ? 'Editar evaluación' : 'Nueva evaluación',
      body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [
        a ? { label: 'Eliminar', kind: 'danger-ghost', icon: 'trash', onClick: function () { remove(a.id); } } : null,
        { spacer: true },
        { label: 'Cancelar', kind: 'ghost' },
        { label: a ? 'Guardar' : 'Añadir', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
    if (d.focus === 'grade') setTimeout(function () { const g = form.field('grade'); if (g) g.querySelector('input').focus(); }, 60);
  }

  function toggleDone(a) {
    const done = a.status !== 'done';
    S.setAssessmentStatus(a.id, done ? 'done' : 'pending');
    if (done) {
      ui.toast('«' + a.title + '» marcada como hecha', {
        type: 'success',
        action: a.grade == null ? { label: 'Poner nota', onClick: function () { openForm(a.id, { focus: 'grade' }); } } : null
      });
    }
  }

  function remove(id) {
    const rec = S.deleteAssessment(id);
    if (rec) ui.toast('Evaluación eliminada', { action: { label: 'Deshacer', onClick: function () { S.restore('assessments', rec); } } });
  }

  function isExamType(type) { const t = U.byId(U.ASSESSMENT_TYPES, type); return !t || t.group === 'exam'; }

  /* ── Piezas ──────────────────────────────────────────────── */

  function gradeText(a) {
    return U.fmtNum(a.grade, 2) + (a.maxGrade !== 10 ? '/' + U.fmtNum(a.maxGrade, 1) : '');
  }

  /** Nota con su color (según la nota sobre 10) y, si no es sobre 10, también el máximo. */
  function gradeTag(a) { return ui.gradeTag(a.grade / a.maxGrade * 10, { text: gradeText(a), title: 'Nota obtenida' + (a.maxGrade !== 10 ? ' · ' + U.fmtNum(a.grade / a.maxGrade * 10, 2) + ' sobre 10' : '') }); }

  /** Fila de evaluación. o: { showSubject, compact } */
  function row(a, o) {
    o = o || {};
    const s = S.subject(a.subjectId);
    const exam = C.isExam(a);
    const done = a.status === 'done';
    const days = a.date ? U.daysFromToday(a.date) : null;
    const late = !done && days != null && days < 0;
    const cov = exam && !done ? C.coverage(a) : null;
    const comp = a.componentId && s ? s.evaluation.find(function (c) { return c.id === a.componentId; }) : null;

    const meta = [
      o.showSubject && s ? ui.subjectChip(s) : null,
      a.time ? el('span', { text: a.time }) : null,
      a.place && !o.compact ? el('span', { text: a.place }) : null,
      comp ? ui.pill('plain', 'layers', comp.name + (comp.weight != null ? ' · ' + U.fmtNum(comp.weight) + ' %' : ''), 'Bloque de la nota')
        : a.weight != null ? ui.pill('plain', 'layers', U.fmtNum(a.weight) + ' % de la nota', 'Peso en la nota') : null,
      o.showSubject && !o.compact && s ? ui.facts(s, { only: ['level', 'semester'] }) : null,
      a.group && a.members.length && !o.compact ? el('span', { class: 'group-members', text: 'Con ' + a.members.join(', ') }) : null,
      cov && cov.total ? el('span', { class: 'arow__cov' + (cov.done === cov.total ? ' is-full' : '') },
        [I.status(cov.done === cov.total ? 'studied' : cov.done ? 'studying' : 'pending', 12),
          el('span', { text: cov.done + '/' + cov.total + (cov.whole ? ' temas (todo el temario)' : ' temas') + ' estudiados' })]) : null
    ].filter(Boolean);

    let side;
    if (done && a.grade != null) side = gradeTag(a);
    else if (done) side = el('span', { class: 'arow__when muted', text: 'Hecha' });
    else if (days != null && days >= 0 && days <= 7) {
      // Cuenta atrás destacada la última semana
      side = el('span', { class: 'arow__count arow__count--' + (days <= 3 ? 'hot' : 'warm'), title: U.relDay(a.date) }, [
        el('strong', { text: days === 0 ? 'Hoy' : String(days) }),
        days === 0 ? null : el('small', { text: days === 1 ? 'día' : 'días' })
      ]);
    }
    else if (days != null) side = el('span', { class: 'arow__when' + (late ? ' is-late' : ''), text: U.relDay(a.date) });
    else side = el('span', { class: 'arow__when muted', text: 'Sin fecha' });

    return el('div', { class: 'arow arow--' + (exam ? 'exam' : 'task') + (done ? ' is-done' : '') + (late ? ' is-late' : '') + (o.compact ? ' arow--compact' : ''),
      style: s ? { '--c': U.colorHex(s.color) } : null }, [
      el('button', {
        type: 'button', class: 'arow__check', role: 'checkbox', 'aria-checked': String(done),
        'aria-label': (done ? 'Marcar como pendiente: ' : 'Marcar como hecha: ') + a.title,
        title: done ? 'Hecha · marcar como pendiente' : 'Marcar como hecha',
        'data-focus-key': 'check-' + a.id,
        on: { click: function () { toggleDone(a); } }
      }, I.get('check', 12)),
      ui.dateBlock(a.date),
      el('button', { type: 'button', class: 'arow__main', 'data-focus-key': 'assess-' + a.id, on: { click: function () { openForm(a.id); } } }, [
        el('span', { class: 'arow__title' }, [
          el('span', { class: 'arow__name', text: a.title }),
          ui.badge(U.nameOf(U.ASSESSMENT_TYPES, a.type), exam ? 'accent' : 'info'),
          a.group ? ui.badge('En grupo', 'neutral') : null
        ]),
        meta.length ? el('span', { class: 'arow__meta' }, meta) : null
      ]),
      side
    ]);
  }

  function section(title, items, o) {
    if (!items.length) return null;
    return el('section', { class: 'card card--list' + (o.tone ? ' card--' + o.tone : '') }, [
      el('div', { class: 'group-head' }, [
        o.icon ? I.get(o.icon, 15) : null,
        el('h3', { text: title }), el('span', { class: 'muted', text: String(items.length) }),
        o.action || null
      ]),
      o.hint ? el('p', { class: 'group-hint', text: o.hint }) : null,
      el('div', { class: 'rows' }, items.map(function (a) { return row(a, o); }))
    ]);
  }

  function monthTitle(k) {
    const d = U.fromKey(k);
    const t = U.MONTHS[d.getMonth()];
    return t.charAt(0).toUpperCase() + t.slice(1) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
  }

  /** Secciones: pasadas sin marcar, próximas por mes, sin fecha y hechas (plegadas). */
  function sections(list, o, state) {
    const today = U.todayKey();
    const pending = list.filter(function (a) { return a.status === 'pending'; });
    const late = pending.filter(function (a) { return a.date && a.date < today; });
    const next = pending.filter(function (a) { return a.date && a.date >= today; });
    const undated = pending.filter(function (a) { return !a.date; });
    const done = list.filter(function (a) { return a.status === 'done'; }).reverse();

    const out = [];
    out.push(section('Fecha pasada sin marcar', late, Object.assign({}, o, {
      tone: 'warning', icon: 'alert', hint: '¿Ya las hiciste? Márcalas como hechas y, si quieres, apunta la nota.'
    })));
    const months = [];
    next.forEach(function (a) {
      const key = a.date.slice(0, 7);
      let g = months.find(function (x) { return x.key === key; });
      if (!g) { g = { key: key, title: monthTitle(a.date), items: [] }; months.push(g); }
      g.items.push(a);
    });
    months.forEach(function (g) { out.push(section(g.title, g.items, o)); });
    out.push(section('Sin fecha', undated, o));
    if (done.length) {
      out.push(section('Hechas', state.showDone ? done : [], o) || el('section', { class: 'card card--list' }, [
        el('div', { class: 'group-head' }, [el('h3', { text: 'Hechas' }), el('span', { class: 'muted', text: String(done.length) })])
      ]));
      const last = out[out.length - 1];
      last.querySelector('.group-head').appendChild(ui.button(state.showDone ? 'Ocultar' : 'Mostrar', {
        size: 'sm', kind: 'ghost', icon: state.showDone ? 'chevronDown' : 'chevronRight',
        className: 'group-head__toggle', focusKey: 'toggle-done',
        onClick: function () { state.showDone = !state.showDone; UOS.router.refresh(); }
      }));
    }
    return out.filter(Boolean);
  }

  /* ── Tabla ───────────────────────────────────────────────── */

  let tableSort = { key: 'date', dir: 1 };

  /** Todas las evaluaciones (también las hechas), ordenables por columnas. */
  function assessmentsTable(list) {
    const T = UOS.feature.tables;
    const set = function (a, patch) { T.commit('assessments', 'assessments', a.id, function () { S.saveAssessment(Object.assign({ id: a.id }, patch)); }); };
    const block = function (a) { return a.componentId ? (subj(a).evaluation || []).find(function (x) { return x.id === a.componentId; }) || null : null; };
    const mark = function (status) {
      return function (ids) {
        const before = ids.map(S.assessment).filter(function (a) { return a && a.status !== status; });
        before.forEach(function (a) { S.setAssessmentStatus(a.id, status); });
        const done = status === 'done';
        ui.toast(before.length ? U.plural(before.length, 'evaluación marcada', 'evaluaciones marcadas') + (done ? ' como ' + (before.length === 1 ? 'hecha' : 'hechas') : ' como ' + (before.length === 1 ? 'pendiente' : 'pendientes')) : 'Ya estaban así: no ha cambiado nada', {
          type: 'success', action: before.length ? { label: 'Deshacer', onClick: function () {
            const now = Date.now();
            S.restoreMany('assessments', before.map(function (a) { return Object.assign({}, a, { updatedAt: now }); }));
          } } : null });
      };
    };
    const edit = {
      date: function (a) { return T.dateCell('assessments', 'date', a, { value: a.date, label: 'Fecha de ' + a.title, save: function (v) { set(a, { date: v }); } }); },
      weight: function (a) {
        const c = block(a);
        return T.numberCell('assessments', 'weight', a, { value: a.weight, min: 0, max: 100, label: 'Peso de ' + a.title, title: c ? 'Vacío: cuenta con el peso de su bloque, «' + c.name + '»' : 'Peso en la nota (%)',
          save: function (v) { set(a, { weight: v }); } });
      },
      state: function (a) { return T.selectCell('assessments', 'state', a, { value: a.status, options: [{ id: 'pending', name: 'Pendiente' }, { id: 'done', name: 'Hecha' }], label: 'Estado de ' + a.title, save: function (v) { set(a, { status: v }); } }); },
      grade: function (a) {
        const inp = T.numberCell('assessments', 'grade', a, { value: a.grade, min: 0, max: a.maxGrade, label: 'Nota de ' + a.title, title: 'Sobre ' + U.fmtNum(a.maxGrade) + '. Al ponerla queda como hecha.',
          save: function (v) { set(a, v == null ? { grade: null } : { grade: v, status: 'done' }); } });
        return a.maxGrade === 10 ? inp : [inp, el('small', { class: 'muted', text: ' /' + U.fmtNum(a.maxGrade) })];
      }
    };
    const today = U.todayKey();
    const state = function (a) { return a.status === 'done' ? 2 : a.date && a.date < today ? 0 : 1; };
    const on10 = function (a) { return a.grade == null ? null : a.grade / a.maxGrade * 10; };
    const subj = function (a) { return S.subject(a.subjectId) || { name: '', color: '' }; };
    const weight = function (a) {
      if (a.weight != null) return a.weight;
      const c = a.componentId ? (subj(a).evaluation || []).find(function (x) { return x.id === a.componentId; }) : null;
      return c ? { block: c } : null;
    };
    const dash = function () { return el('span', { class: 'muted', text: '—' }); };
    const nDone = list.filter(function (a) { return a.status === 'done'; }).length;
    return T.view({ key: 'assessments', edit: edit,
      pick: [{ label: 'Pendientes', icon: 'clock', run: mark('pending') }, { label: 'Hechas', icon: 'check', kind: 'primary', run: mark('done') }], table: {
      key: 'at', rows: list, sort: tableSort, onSort: function (x) { tableSort = x; UOS.router.refresh(); },
      name: function (a) { return a.title; }, onOpen: function (a) { openForm(a.id); },
      cols: [
        { key: 'title', label: 'Evaluación', cls: 'rtable__name', val: function (a) { return U.norm(a.title); },
          cell: function (a) { return [el('span', { text: a.title }), a.group ? ui.badge('En grupo', 'neutral') : null]; } },
        { key: 'subject', label: 'Asignatura', val: function (a) { return U.norm(subj(a).name); }, cell: function (a) { return ui.subjectChip(subj(a)); } },
        { key: 'type', label: 'Tipo', val: function (a) { return U.norm(U.nameOf(U.ASSESSMENT_TYPES, a.type)); },
          cell: function (a) { return ui.badge(U.nameOf(U.ASSESSMENT_TYPES, a.type), C.isExam(a) ? 'accent' : 'info'); } },
        { key: 'date', label: 'Fecha', text: function (a) { return a.date ? a.date.split('-').reverse().join('/') + (a.time ? ' ' + a.time : '') : ''; }, val: function (a) { return a.date || '9999'; }, cell: function (a) { return a.date ? U.fmtDate(a.date) + (a.time ? ' · ' + a.time : '') : dash(); } },
        { key: 'block', label: 'Bloque', long: 'Bloque de la guía', off: true, val: function (a) { const c = block(a); return c ? U.norm(c.name) : 'zz'; }, cell: function (a) { const c = block(a); return c ? c.name : dash(); } },
        { key: 'place', label: 'Lugar', long: 'Lugar o forma de entrega', off: true, val: function (a) { return U.norm(a.place) || 'zz'; }, cell: function (a) { return a.place || dash(); } },
        { key: 'weight', label: 'Peso', long: 'Peso en la nota', num: true, val: function (a) { const w = weight(a); return w == null ? -1 : w.block ? w.block.weight || 0 : w; },
          cell: function (a) { const w = weight(a); return w == null ? dash() : w.block ? el('span', { title: 'Bloque: ' + w.block.name, text: w.block.weight != null ? U.fmtNum(w.block.weight) + ' % (bloque)' : w.block.name }) : U.fmtNum(w) + ' %'; } },
        { key: 'state', label: 'Estado', val: state, cell: function (a) { const x = state(a); return ui.badge(x === 2 ? 'Hecha' : x === 0 ? 'Sin marcar' : 'Pendiente', x === 2 ? 'success' : x === 0 ? 'warning' : 'neutral'); } },
        { key: 'grade', label: 'Nota', num: true, val: function (a) { const n = on10(a); return n == null ? -1 : n; }, cell: function (a) { return a.grade != null ? gradeTag(a) : dash(); } }
      ],
      foot: { title: U.plural(list.length, 'evaluación', 'evaluaciones') + ': ' + U.plural(nDone, 'hecha', 'hechas') + ' y ' + U.plural(list.length - nDone, 'pendiente', 'pendientes') }
    } });
  }

  /* ── Vista global ────────────────────────────────────────── */

  UOS.views.assessments = {
    nav: 'assessments',
    title: function () { return 'Evaluaciones'; },
    render: function () {
      const active = new Set(C.scopedSubjects().map(function (s) { return s.id; }));
      const all = S.assessments().filter(function (a) { return active.has(a.subjectId); });
      const list = all.filter(function (a) {
        if (viewState.filter === 'all') return true;
        return (C.isExam(a) ? 'exam' : 'task') === viewState.filter;
      });
      const nExams = C.upcoming({ group: 'exam' }).length;
      const nTasks = C.upcoming({ group: 'task' }).length;

      const head = ui.pageHead({
        title: 'Evaluaciones',
        subtitle: U.plural(nExams, 'examen pendiente', 'exámenes pendientes') + ' · ' + U.plural(nTasks, 'entrega pendiente', 'entregas pendientes'),
        more: [{ label: 'Pegar fechas de examen', icon: 'list', title: 'Pegar el calendario de exámenes de la facultad', onClick: function () { UOS.feature.career.openExamPaste(); } },
          list.length > 1 ? { label: 'Marcar varias a la vez', icon: 'check', onClick: function () { UOS.feature.tables.startSelect('assessments'); } } : null],
        actions: [ui.button('Nueva evaluación', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })]
      });

      const filter = ui.segTabs({ label: 'Tipo', key: 'afilter', value: viewState.filter, list: [['all', 'Todas'], ['exam', 'Exámenes'], ['task', 'Trabajos y prácticas']],
        onPick: function (v) { viewState.filter = v; UOS.router.refresh(); } });
      // Marcar varias se hace en la tabla, aunque la vista elegida sea la lista.
      const mode = UOS.feature.tables.selecting('assessments') ? 'table' : S.settings().views.assessments;
      const modes = ui.segTabs({ label: 'Vista', key: 'aview', value: mode, list: [['list', 'Lista'], ['table', 'Tabla']],
        onPick: function (v) { S.updateSettings({ views: Object.assign({}, S.settings().views, { assessments: v }) }); } });

      let body;
      if (!all.length) {
        body = ui.empty({
          icon: 'exam', title: 'Sin exámenes ni entregas',
          text: active.size ? 'Añade fechas de exámenes, parciales y entregas. Aparecerán en el inicio con su cuenta atrás.' : 'Primero crea una asignatura.',
          actions: [active.size
            ? ui.button('Nueva evaluación', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })
            : ui.button('Nueva asignatura', { kind: 'primary', icon: 'plus', onClick: function () { UOS.feature.subjects.openForm(); } })]
        });
      } else if (mode === 'table') {
        body = list.length ? assessmentsTable(list) : ui.empty({ compact: true, icon: 'search', title: 'Nada con este filtro' });
      } else {
        const secs = sections(list, { showSubject: true }, viewState);
        body = secs.length ? el('div', { class: 'stack' }, secs) : ui.empty({ compact: true, icon: 'search', title: 'Nada con este filtro' });
      }
      return el('div', { class: 'page' }, [head, UOS.feature.scope.bar(), all.length ? el('div', { class: 'view-bar' }, [filter, modes]) : null, body]);
    }
  };

  /* ── Pestaña de la asignatura ────────────────────────────── */

  function renderTab(s) {
    const st = tabState[s.id] || (tabState[s.id] = { showDone: false });
    const list = S.assessments(s.id);
    const add = function () { openForm(null, { subjectId: s.id }); };
    if (!list.length) {
      return el('div', { class: 'card card--list' }, ui.empty({
        icon: 'exam', title: 'Sin evaluaciones',
        text: 'Añade los exámenes, parciales y entregas de ' + s.name + ', con los temas que entran y su peso en la nota.',
        actions: [ui.button('Nueva evaluación', { kind: 'primary', icon: 'plus', onClick: add })]
      }));
    }
    const g = UOS.feature.grades.summary(s.id);
    return el('div', { class: 'stack' }, [
      el('div', { class: 'toolbar' }, [
        g ? el('a', { class: 'toolbar__note', href: UOS.router.subjectHref(s.id, 'notas'), title: 'Ver notas y calculadora' },
          [I.get('award', 15), el('span', { text: U.fmtNum(g.value, 2) + ' · ' + g.detail })]) : null,
        el('span', { class: 'toolbar__spacer' }),
        ui.button('Nueva evaluación', { kind: 'primary', icon: 'plus', onClick: add })
      ]),
      sections(list, {}, st)
    ]);
  }

  UOS.feature.assessments = { openForm, row, renderTab, toggleDone, remove };
})();
