/* University OS — asignaturas: lista, ficha con pestañas, formulario,
   archivar y eliminar en cascada. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const TABS = [
    { id: 'resumen', name: 'Resumen' },
    { id: 'temas', name: 'Temas' },
    { id: 'documentos', name: 'Documentos' },
    { id: 'apuntes', name: 'Apuntes' },
    { id: 'evaluaciones', name: 'Evaluaciones' },
    { id: 'notas', name: 'Notas' }
  ];

  const viewState = { showArchived: false };
  const href = function (id, tab) { return UOS.router.subjectHref(id, tab); };

  /* ── Acciones ────────────────────────────────────────────── */

  /** Primer color que no use ya otra asignatura activa. */
  function suggestColor() {
    const used = new Set(S.subjects({ archived: false }).map(function (s) { return s.color; }));
    const free = U.SUBJECT_COLORS.find(function (c) { return !used.has(c.id); });
    return (free || U.SUBJECT_COLORS[0]).id;
  }

  /** Curso y periodo para una asignatura nueva: los del filtro puesto o, si no hay, los de la última creada. */
  function newDefaults() {
    const f = C.scope();
    const last = S.subjects().slice().sort(function (a, b) { return b.createdAt - a.createdAt; })[0];
    return {
      level: f.level || (last ? last.level : ''),
      semester: f.semester && f.semester !== 'anual' ? f.semester : f.semester || (last ? last.semester : '')
    };
  }

  function openForm(id) {
    const s = id ? S.subject(id) : null;
    const f = ui.form([
      { name: 'name', label: 'Nombre', required: true, placeholder: 'Ej. Cálculo II', autofocus: true, maxlength: 120 },
      { name: 'level', label: 'Curso', type: 'select', options: U.LEVELS, width: 'third', hint: 'De la carrera: 1.º, 2.º…' },
      { name: 'semester', label: 'Periodo', type: 'select', options: U.SEMESTERS, width: 'third' },
      { name: 'credits', label: 'Créditos ECTS', type: 'number', min: 0, max: 60, step: 0.5, width: 'third', inputmode: 'decimal' },
      { name: 'code', label: 'Código', placeholder: 'Ej. 801234', width: 'half', maxlength: 40 },
      { name: 'targetGrade', label: 'Nota objetivo', type: 'number', min: 5, max: 10, step: 0.1, width: 'half', inputmode: 'decimal',
        hint: 'Opcional: la nota que quieres sacar.' },
      { name: 'goalHours', label: 'Objetivo de estudio a la semana (horas)', type: 'number', min: 0.5, max: 100, step: 0.5, inputmode: 'decimal',
        hint: 'Opcional. Se compara con lo que registras con el cronómetro o a mano.' },
      { name: 'color', label: 'Color', type: 'color' },
      { type: 'heading', label: 'Profesorado' },
      { name: 'teacher', label: 'Profesor/a', width: 'half', maxlength: 120, placeholder: 'Nombre y apellidos' },
      { name: 'teacherEmail', label: 'Correo', type: 'email', width: 'half', maxlength: 160, placeholder: 'nombre@universidad.es' },
      { name: 'officeHours', label: 'Tutorías', placeholder: 'Ej. Martes 10:00–12:00, despacho 2.14', maxlength: 300 },
      { name: 'description', label: 'Descripción', type: 'textarea', rows: 3, maxlength: 4000,
        placeholder: 'De qué va, cómo se evalúa, enlaces al campus virtual…' }
    ], s ? Object.assign({}, s, { goalHours: s.weeklyGoal != null ? s.weeklyGoal / 60 : null }) : Object.assign({ color: suggestColor() }, newDefaults()),
    { onSubmit: function () { if (save()) m.close(true); } });

    function save() {
      if (!f.validate()) return false;
      const v = f.get();
      v.weeklyGoal = v.goalHours != null ? Math.round(v.goalHours * 60) : null;
      delete v.goalHours;
      const rec = S.saveSubject(Object.assign({ id: s ? s.id : null }, v));
      if (s) {
        ui.toast('Cambios guardados', { type: 'success' });
      } else {
        UOS.router.go('asignaturas/' + encodeURIComponent(rec.id) + '/temas');
        ui.toast('Asignatura creada. Ahora añade su temario.', { type: 'success' });
      }
      return true;
    }

    const m = ui.modal({
      title: s ? 'Editar asignatura' : 'Nueva asignatura',
      body: f.node,
      beforeClose: discardGuard(f),
      actions: [
        { label: 'Cancelar', kind: 'ghost' },
        { label: s ? 'Guardar' : 'Crear asignatura', kind: 'primary', primary: true, onClick: save }
      ]
    });
  }

  /** Para modales con formulario: si hay cambios sin guardar, pregunta antes de cerrar. */
  function discardGuard(f) {
    return function () {
      if (!f.isDirty()) return true;
      return ui.confirm({ title: '¿Descartar los cambios?', message: 'Lo que has escrito no se guardará.', confirmLabel: 'Descartar', danger: true });
    };
  }

  function toggleArchive(id) {
    const s = S.subject(id);
    if (!s) return;
    S.saveSubject({ id: id, archived: !s.archived });
    ui.toast(s.archived ? 'Asignatura recuperada' : 'Asignatura archivada: ya no sale en el inicio', {
      type: 'success',
      action: { label: 'Deshacer', onClick: function () { S.saveSubject({ id: id, archived: s.archived }); } }
    });
  }

  async function confirmDelete(id) {
    const s = S.subject(id);
    if (!s) return;
    const fp = S.footprint(id);
    const details = [];
    if (fp.units) details.push(U.plural(fp.units, 'tema', 'temas'));
    if (fp.documents) details.push(U.plural(fp.documents, 'documento', 'documentos') + ' (' + U.fmtBytes(fp.bytes) + ')');
    if (fp.notes) details.push(U.plural(fp.notes, 'apunte', 'apuntes'));
    if (fp.assessments) details.push(U.plural(fp.assessments, 'evaluación', 'evaluaciones'));
    if (fp.sessions) details.push(U.plural(fp.sessions, 'sesión de estudio', 'sesiones de estudio'));
    if (fp.events) details.push(U.plural(fp.events, 'evento del calendario', 'eventos del calendario'));
    const ok = await ui.confirm({
      title: 'Eliminar «' + s.name + '»',
      message: details.length ? 'Se borrará para siempre, junto con:' : 'Se borrará para siempre.',
      details: details,
      note: s.archived ? '' : 'Si solo has terminado la asignatura, mejor archívala: deja de salir en el inicio y no pierdes nada.',
      confirmLabel: 'Eliminar para siempre',
      danger: true
    });
    if (!ok) return;
    UOS.router.go('asignaturas');
    if (await S.deleteSubject(id)) ui.toast('Asignatura eliminada', { type: 'success' });
  }

  /* ── Piezas compartidas ──────────────────────────────────── */

  /** Leyenda de estados con recuentos. */
  function statusLegend(c) {
    return el('ul', { class: 'legend' }, U.UNIT_STATUS.slice().reverse().map(function (st) {
      return el('li', { class: 'legend__item' }, [
        el('span', { class: 'legend__icon status-btn--' + st.id }, I.status(st.id, 14)),
        el('span', { text: st.name }),
        el('strong', { text: String(c[st.id]) })
      ]);
    }));
  }

  /** Nota de la tarjeta: final o provisional, solo con lo calificado (nunca inventada). */
  function gradeLine(s) {
    const ev = C.evaluation(s.id);
    if (!ev || ev.current == null) return null;
    const fmt = function (n) { return U.fmtNum(n, 2); };
    let tone, label, value;
    if (ev.final != null) {
      tone = ev.passed ? 'success' : 'danger';
      label = ev.passed ? 'Aprobada' : 'Suspendida';
      value = fmt(ev.final);
    } else {
      tone = ev.current >= 5 ? 'info' : 'warning';
      label = ev.current >= 5 ? 'Va aprobando' : 'Por debajo de 5';
      value = fmt(ev.current);
    }
    return el('div', { class: 'scard__grade' }, [
      ui.gradeTag(ev.final != null ? ev.final : ev.current, { text: value }),
      el('span', { class: 'scard__gradeinfo' }, [ui.badge(label, tone),
        el('small', { class: 'muted', text: ev.final != null ? 'Nota final' : 'Provisional · ' + U.fmtNum(ev.gradedW, 0) + ' % calificado' })])
    ]);
  }

  function subjectCard(s) {
    const c = C.subjectProgress(s.id);
    const next = C.nextAssessment(s.id);
    const hex = U.colorHex(s.color);
    return el('a', { class: 'scard', href: href(s.id), style: { '--c': hex } }, [
      el('div', { class: 'scard__head' }, [
        el('span', { class: 'scard__mark', text: (s.name.trim()[0] || '?').toUpperCase() }),
        el('span', { class: 'scard__badges' }, [s.archived ? ui.badge('Archivada', 'neutral') : UOS.feature.course.badge(s),
          !s.archived && C.isBehind(s, C.scope().level) ? ui.badge('Pendiente de ' + U.nameOf(U.LEVELS, s.level).replace(' curso', ''), 'warning') : null])
      ]),
      el('h3', { class: 'scard__name', text: s.name }),
      ui.facts(s),
      el('p', { class: 'scard__teacher' }, s.teacher ? [I.get('user', 13), el('span', { text: s.teacher })] : null),
      gradeLine(s),
      el('div', { class: 'scard__progress' }, [
        ui.progressBar(c, { thin: true }),
        el('span', { class: 'scard__pct', text: c.total ? c.done + '/' + c.total + ' temas' : 'Sin temas' })
      ]),
      el('div', { class: 'scard__foot' }, [
        next
          ? el('span', { class: 'scard__next' + (U.daysFromToday(next.date) <= 7 ? ' is-soon' : '') }, [I.get('calendar', 13),
            el('span', { text: U.nameOf(U.ASSESSMENT_TYPES, next.type) + ' ' + U.relDay(next.date).toLowerCase() })])
          : el('span', { class: 'scard__next is-muted', text: 'Sin fechas próximas' }),
        el('span', { class: 'scard__counts', title: 'Documentos y apuntes' }, [
          I.get('file', 13), el('span', { text: String(S.documents(s.id).length) }),
          I.get('pen', 13), el('span', { text: String(S.notes(s.id).length) })
        ])
      ])
    ]);
  }

  /* ── Filtro de la vista: periodo y curso ─────────────────────
     Se guarda en este dispositivo y se aplica a la vez en el inicio, Asignaturas,
     Evaluaciones, Calendario y Expediente. «1.er cuatrimestre» incluye las anuales. */

  function scopeBar(o) {
    o = o || {};
    const f = C.scope();
    const on = !!(f.semester || f.level);
    const perScreen = S.settings().scopeMode === 'screen';
    const pool = S.subjects({ archived: false }).concat(o.records ? S.records() : []);
    if (!on && !pool.some(function (x) { return x.semester || x.level; })) return null;
    const levels = U.LEVELS.filter(function (l) { return l.id && (l.id === f.level || pool.some(function (x) { return x.level === l.id; })); });
    const set = C.setScope;
    const sem = el('select', { class: 'input select input--sm', 'aria-label': 'Periodo', 'data-focus-key': 'scope-sem' },
      [el('option', { value: '', text: 'Todo el año' })].concat(U.SEMESTERS.filter(function (x) { return x.id; }).map(function (x) {
        return el('option', { value: x.id, text: x.id === 'anual' ? 'Solo anuales' : x.name });
      })));
    sem.value = f.semester;
    sem.addEventListener('change', function () { set({ semester: sem.value }); });
    const lev = levels.length ? el('select', { class: 'input select input--sm', 'aria-label': 'Curso', 'data-focus-key': 'scope-lev' },
      [el('option', { value: '', text: 'Todos los cursos' })].concat(levels.map(function (x) { return el('option', { value: x.id, text: x.name }); }))) : null;
    if (lev) { lev.value = f.level; lev.addEventListener('change', function () { set({ level: lev.value }); }); }
    let hiddenN = 0;
    if (on) hiddenN = S.subjects({ archived: false }).filter(function (s) { return !C.inScope(s); }).length;
    return el('div', { class: 'scope' + (on ? ' is-on' : '') }, [
      I.get('sliders', 14),
      el('span', { class: 'scope__label', text: (on ? 'Viendo' : 'Ver') + (perScreen ? ' (esta pantalla)' : ''), title: perScreen ? 'Cada pantalla tiene su filtro. Cámbialo en Ajustes → Apariencia.' : 'El mismo filtro en todas las pantallas. Cámbialo en Ajustes → Apariencia.' }),
      sem, lev,
      on ? el('span', { class: 'scope__note small muted', text: hiddenN ? U.plural(hiddenN, 'asignatura oculta', 'asignaturas ocultas') : '' }) : null,
      on ? ui.button('Ver todo', { size: 'sm', kind: 'ghost', icon: 'x', title: 'Quitar el filtro' + (hiddenN ? ' (' + U.plural(hiddenN, 'asignatura oculta', 'asignaturas ocultas') + ')' : ''), onClick: function () { set({ semester: '', level: '' }); } }) : null
    ]);
  }
  UOS.feature.scope = { bar: scopeBar };

  /* ── Curso y periodo de varias asignaturas a la vez ──────── */

  function openBulk() {
    const list = S.subjects({ archived: false });
    if (!list.length) return;
    const keep = { id: '*', name: 'No cambiar' };
    const form = ui.form([
      { name: 'ids', label: 'Asignaturas', type: 'checklist', options: list.map(function (s) {
        return { id: s.id, name: s.name + ([s.level ? U.nameOf(U.LEVELS, s.level) : '', s.semester ? U.nameOf(U.SEMESTERS, s.semester) : ''].filter(Boolean).length
          ? ' (' + [s.level ? U.nameOf(U.LEVELS, s.level) : '', s.semester ? U.nameOf(U.SEMESTERS, s.semester) : ''].filter(Boolean).join(', ') + ')' : ' (sin curso)') };
      }), hint: 'Marca las que quieras cambiar.' },
      { name: 'level', label: 'Curso', type: 'select', options: [keep].concat(U.LEVELS), width: 'half' },
      { name: 'semester', label: 'Periodo', type: 'select', options: [keep].concat(U.SEMESTERS), width: 'half' }
    ], { ids: list.filter(function (s) { return !s.level; }).map(function (s) { return s.id; }), level: '*', semester: '*' },
    { onSubmit: function () { if (save()) m.close(true); } });
    function save() {
      const v = form.get();
      if (!v.ids.length) { form.setError('ids', 'Marca al menos una.'); return false; }
      if (v.level === '*' && v.semester === '*') { form.setError('level', 'Elige el curso, el periodo o los dos.'); return false; }
      const before = v.ids.map(function (id) { return S.subject(id); }).filter(Boolean);
      before.forEach(function (s) {
        const patch = { id: s.id };
        if (v.level !== '*') patch.level = v.level;
        if (v.semester !== '*') patch.semester = v.semester;
        S.saveSubject(patch);
      });
      ui.toast(U.plural(before.length, 'asignatura cambiada', 'asignaturas cambiadas'), { type: 'success', action: { label: 'Deshacer', onClick: function () {
        before.forEach(function (s) { S.saveSubject({ id: s.id, level: s.level, semester: s.semester }); });
      } } });
      return true;
    }
    const m = ui.modal({ title: 'Curso y periodo de varias', size: 'sm', body: form.node,
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Aplicar', kind: 'primary', primary: true, onClick: save }] });
  }

  /* ── Tabla ───────────────────────────────────────────────── */

  let tableSort = { key: 'level', dir: 1 };
  const SEM_ORDER = { '1C': 1, '2C': 2, anual: 3 };

  /** Todas las asignaturas de un vistazo, ordenables por columnas. La nota, solo con lo calificado. */
  function subjectsTable(list) {
    const T = UOS.feature.tables;
    const info = new Map(list.map(function (s) {
      const ev = C.evaluation(s.id);
      const n = ev ? (ev.final != null ? ev.final : ev.current) : null;
      return [s.id, { n: n, final: !!ev && ev.final != null, ev: ev, c: C.subjectProgress(s.id), next: C.nextAssessment(s.id), k: C.kindGrades(s.id), att: C.attendance(s.id) }];
    }));
    const of = function (s) { return info.get(s.id); };
    const dash = function () { return el('span', { class: 'muted', text: '—' }); };
    const totalCredits = list.reduce(function (n, s) { return n + (s.credits || 0); }, 0);
    // Trabajos, asistencia y examen: la media de cada parte. Salen solas en cuanto hay alguna nota.
    const kindCol = function (k) {
      return { key: k.id, label: k.short, long: k.name, num: true, off: !list.some(function (s) { const x = of(s).k[k.id]; return x.grade != null || x.comps.length; }),
        val: function (s) { const g = of(s).k[k.id].grade; return g == null ? -1 : g; },
        text: function (s) { const g = of(s).k[k.id].grade; return g == null ? '' : U.fmtNum(g, 2); },
        cell: function (s) { const x = of(s).k[k.id]; return x.grade == null ? dash() : ui.gradeTag(x.grade, { title: k.name + ': ' + (x.comps.some(function (c) { return c.kept; }) ? 'media guardada de otro curso' : x.comps.some(function (c) { return c.fixed; }) ? 'media puesta a mano' : 'media de lo calificado') }); } };
    };
    const set = function (s, patch) { T.commit('subjects', 'subjects', s.id, function () { S.saveSubject(Object.assign({ id: s.id }, patch)); }); };
    const kindEdit = function (k) {
      return function (s) {
        const x = of(s).k[k.id];
        if (!x.comps.length) return ui.button('Poner', { size: 'sm', kind: 'ghost', title: 'Poner la media y el peso de ' + k.name.toLowerCase(), onClick: function () { UOS.feature.averages.open(s.id); } });
        if (x.comps.length > 1) return el('span', { class: 'muted', title: 'Tiene varios bloques de este tipo: cámbialos en la pestaña Notas', text: x.grade == null ? '—' : U.fmtNum(x.grade, 2) });
        const c = x.comps[0], auto = !c.direct;
        return T.numberCell('subjects', k.id, s, { value: auto ? null : c.directGrade, min: 0, max: 10, label: k.name + ' de ' + s.name,
          placeholder: auto && c.grade != null ? U.fmtNum(c.grade, 2) : '—',
          title: auto ? 'Calculada con tus evaluaciones. Si escribes otra, cuenta la tuya.' : c.linked.length ? 'Puesta a mano. Bórrala para volver a calcularla.' : null,
          save: function (v) {
            set(s, { evaluation: S.subject(s.id).evaluation.map(function (b) { return b.id === c.id ? Object.assign({}, b, { grade: v, fixed: v != null, kept: v != null && b.kept }) : b; }) });
          } });
      };
    };
    const edit = {
      credits: function (s) { return T.numberCell('subjects', 'credits', s, { value: s.credits, min: 0, max: 60, label: 'Créditos de ' + s.name, save: function (v) { set(s, { credits: v }); } }); },
      level: function (s) { return T.selectCell('subjects', 'level', s, { value: s.level, options: T.LEVELS, label: 'Curso de ' + s.name, save: function (v) { set(s, { level: v }); } }); },
      semester: function (s) { return T.selectCell('subjects', 'semester', s, { value: s.semester, options: T.SEMESTERS, label: 'Periodo de ' + s.name, save: function (v) { set(s, { semester: v }); } }); }
    };
    U.GRADE_KINDS.forEach(function (k) { edit[k.id] = kindEdit(k); });
    return T.view({ key: 'subjects', edit: edit, table: {
      key: 'st', rows: list, sort: tableSort, onSort: function (x) { tableSort = x; UOS.router.refresh(); },
      name: function (s) { return s.name; }, onOpen: function (s) { UOS.router.go('asignaturas/' + encodeURIComponent(s.id)); },
      cols: [
        { key: 'name', label: 'Asignatura', cls: 'rtable__name', val: function (s) { return U.norm(s.name); },
          cell: function (s) { return [ui.dot(U.colorHex(s.color)), el('span', { text: s.name }), s.code ? el('span', { class: 'rtable__code', text: s.code }) : null]; } },
        { key: 'credits', label: 'ECTS', long: 'Créditos ECTS', num: true, val: function (s) { return s.credits == null ? -1 : s.credits; }, cell: function (s) { return s.credits != null ? U.fmtNum(s.credits, 1) : dash(); } },
        { key: 'level', label: 'Curso', val: function (s) { return s.level ? Number(s.level) : 99; }, cell: function (s) { return ui.levelCell(s.level); } },
        { key: 'semester', label: 'Cuatr.', long: 'Cuatrimestre', val: function (s) { return SEM_ORDER[s.semester] || 9; }, cell: function (s) { return s.semester ? ui.SEM_SHORT[s.semester] : dash(); } },
        { key: 'units', label: 'Temas', long: 'Temas estudiados', num: true, text: function (s) { const c = of(s).c; return c.total ? c.done + ' de ' + c.total : ''; }, val: function (s) { const c = of(s).c; return c.total ? c.done / c.total : -1; },
          cell: function (s) { const c = of(s).c; return c.total ? c.done + '/' + c.total : dash(); } },
        { key: 'next', label: 'Próxima fecha', text: function (s) { const a = of(s).next; return a ? a.title + ' (' + a.date.split('-').reverse().join('/') + ')' : ''; }, val: function (s) { return of(s).next ? of(s).next.date : '9999'; },
          cell: function (s) { const a = of(s).next; return a ? el('span', { class: U.daysFromToday(a.date) <= 7 ? 'is-soon' : null, title: a.title,
            text: U.nameOf(U.ASSESSMENT_TYPES, a.type) + ' · ' + U.relDay(a.date).toLowerCase() }) : dash(); } },
        { key: 'teacher', label: 'Profesorado', off: true, val: function (s) { return U.norm(s.teacher); }, cell: function (s) { return s.teacher || dash(); } },
        { key: 'absences', label: 'Faltas', num: true, off: true, val: function (s) { return of(s).att.absences; },
          cell: function (s) { const a = of(s).att; return a.limit != null ? a.counted + ' de ' + a.limit : a.absences ? String(a.absences) : dash(); } }
      ].concat([{ key: 'calls', label: 'Conv.', long: 'Convocatorias gastadas', num: true, off: true, val: function (s) { const k = C.calls(s.id); return k ? k.used : -1; },
        text: function (s) { const k = C.calls(s.id); return !k || (!k.used && k.unknown) ? '' : k.used + (k.max != null ? ' de ' + k.max : ''); },
        cell: function (s) { const k = C.calls(s.id); return !k || (!k.used && k.unknown) ? dash() : el('span', { title: UOS.feature.repeat.callsText(k), text: k.used + (k.max != null ? ' de ' + k.max : '') }); } }], U.GRADE_KINDS.map(kindCol), [
        { key: 'grade', label: 'Nota', num: true, keep: true, text: function (s) { return of(s).n == null ? '' : U.fmtNum(of(s).n, 2); }, val: function (s) { return of(s).n == null ? -1 : of(s).n; },
          cell: function (s) { const x = of(s); return x.n == null ? dash() : [x.final ? null : el('small', { class: 'muted rtable__prov', text: 'prov.' }),
            ui.gradeTag(x.n, { title: x.final ? 'Nota final' : 'Provisional: con el ' + U.fmtNum(x.ev.gradedW, 0) + ' % calificado' })]; } }
      ]),
      foot: { name: U.plural(list.length, 'asignatura', 'asignaturas'), credits: U.fmtNum(totalCredits, 1) }
    } });
  }

  /* ── Lista ───────────────────────────────────────────────── */

  UOS.views.subjects = {
    nav: 'subjects',
    title: function () { return 'Asignaturas'; },
    render: function () {
      const active = S.subjects({ archived: false });
      const archived = S.subjects({ archived: true });
      if (!archived.length) viewState.showArchived = false;
      const shown = active.filter(C.inScope);
      const list = viewState.showArchived ? archived : shown;
      const credits = active.reduce(function (n, s) { return n + (s.credits || 0); }, 0);

      const head = ui.pageHead({
        title: 'Asignaturas',
        subtitle: active.length
          ? U.plural(active.length, 'asignatura activa', 'asignaturas activas') + (credits ? ' · ' + U.fmtNum(credits) + ' ECTS' : '')
          : 'Todavía no hay asignaturas',
        more: [
          active.length ? { label: 'Cerrar el curso', icon: 'flag', onClick: function () { UOS.feature.course.open(); } } : null,
          active.length > 1 ? { label: 'Curso y periodo de varias', icon: 'layers', onClick: openBulk } : null,
          { label: 'Ver el expediente', icon: 'cap', onClick: function () { UOS.router.go('expediente'); } }
        ],
        actions: [ui.button('Nueva asignatura', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })]
      });

      const filter = archived.length ? ui.segTabs({ label: 'Activas o archivadas', key: 'subj', value: viewState.showArchived ? 'arch' : 'act',
        list: [['act', 'Activas', active.length], ['arch', 'Archivadas', archived.length]],
        onPick: function (v) { viewState.showArchived = v === 'arch'; UOS.router.refresh(); } }) : null;
      const mode = S.settings().views.subjects;
      const modes = active.length + archived.length > 1 ? ui.segTabs({ label: 'Vista', key: 'subjview', value: mode, list: [['cards', 'Tarjetas'], ['table', 'Tabla']],
        onPick: function (v) { S.updateSettings({ views: Object.assign({}, S.settings().views, { subjects: v }) }); } }) : null;

      let body;
      if (!list.length && !viewState.showArchived && active.length) {
        body = ui.empty({ icon: 'sliders', title: 'Ninguna asignatura con este filtro', text: 'Cambia el periodo o el curso de arriba, o pulsa «Ver todo».' });
      } else if (!list.length) {
        body = ui.empty({
          icon: 'book',
          title: viewState.showArchived ? 'No hay asignaturas archivadas' : 'Empieza añadiendo tus asignaturas',
          text: 'Cada asignatura tiene sus temas, documentos, apuntes y evaluaciones.',
          actions: [ui.button('Nueva asignatura', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })]
        });
      } else if (mode === 'table') {
        body = subjectsTable(list);
      } else {
        // Con asignaturas de varios cursos, agrupadas por curso.
        const levels = Array.from(new Set(list.map(function (s) { return s.level; })));
        if (levels.length > 1) {
          levels.sort(function (a, b) { return (a || '9').localeCompare(b || '9'); });
          body = el('div', { class: 'stack' }, levels.map(function (lv) {
            const items = list.filter(function (s) { return s.level === lv; });
            return el('section', { class: 'level-group', 'data-level': lv || '0' }, [
              el('h2', { class: 'level-group__title' }, [el('span', { text: lv ? U.nameOf(U.LEVELS, lv) : 'Sin curso indicado' }),
                el('span', { class: 'muted', text: String(items.length) })]),
              el('div', { class: 'scard-grid' }, items.map(subjectCard))
            ]);
          }));
        } else body = el('div', { class: 'scard-grid' }, list.map(subjectCard));
      }
      return el('div', { class: 'page' }, [head, viewState.showArchived ? null : scopeBar(),
        filter || modes ? el('div', { class: 'view-bar' }, [filter, modes]) : null, body,
        viewState.showArchived ? null : UOS.feature.career.loadCard()]);
    }
  };

  /* ── Ficha ───────────────────────────────────────────────── */

  function renderOverview(s) {
    const c = C.subjectProgress(s.id);
    const next = C.upcoming({ subjectId: s.id }).slice(0, 4);
    const late = C.overdue({ subjectId: s.id });
    const docs = S.documents(s.id);
    const notes = S.notes(s.id);
    const g = C.grades(s.id);
    const A = UOS.feature.assessments;

    const progress = ui.card({
      title: 'Progreso del temario', icon: 'list',
      action: c.total ? ui.link(href(s.id, 'temas'), 'Ver temas', 'card__link') : null,
      body: c.total ? el('div', { class: 'progress-block' }, [
        el('div', { class: 'progress-block__top' }, [
          ui.ring(c.pct, 56, Math.round(c.pct * 100) + ' % de los temas estudiados'),
          el('div', null, [
            el('p', { class: 'progress-block__big', text: U.pct(c.pct) }),
            el('p', { class: 'muted', text: c.done + ' de ' + c.total + ' temas estudiados o repasados' })
          ])
        ]),
        ui.progressBar(c),
        statusLegend(c)
      ]) : ui.empty({
        compact: true, icon: 'list', title: 'Aún no hay temas',
        text: 'El progreso se calcula con los temas que marques como estudiados.',
        actions: [ui.link(href(s.id, 'temas'), 'Añadir temas', 'btn btn--secondary btn--sm')]
      })
    });

    // Pendientes: las de fecha pasada, las próximas y, si cabe, las que aún no
    // tienen fecha (también están pendientes: no se esconden).
    const undated = S.assessments(s.id).filter(function (a) { return a.status === 'pending' && !a.date; });
    const pendingTotal = late.length + C.upcoming({ subjectId: s.id }).length + undated.length;
    const shown = late.concat(next, undated.slice(0, Math.max(0, 4 - next.length)));
    const upcomingCard = ui.card({
      title: 'Evaluaciones pendientes', icon: 'exam',
      action: [
        pendingTotal > shown.length ? ui.link(href(s.id, 'evaluaciones'), 'Ver las ' + pendingTotal, 'card__link') : null,
        ui.button('Nueva', { icon: 'plus', size: 'sm', kind: 'ghost', onClick: function () { A.openForm(null, { subjectId: s.id }); } })
      ],
      flush: true,
      body: shown.length
        ? el('div', { class: 'rows' }, shown.map(function (a) { return A.row(a, { compact: true }); }))
        : ui.empty({ compact: true, icon: 'calendar', title: 'Sin evaluaciones pendientes', text: 'Añade exámenes y entregas para verlos aquí y en el inicio.' })
    });

    const teacher = ui.card({
      title: 'Profesorado', icon: 'user',
      action: ui.button('', { icon: 'edit', kind: 'ghost', size: 'sm', title: 'Editar', onClick: function () { openForm(s.id); } }),
      body: s.teacher || s.teacherEmail || s.officeHours ? el('dl', { class: 'facts' }, [
        s.teacher ? [el('dt', { text: 'Nombre' }), el('dd', { text: s.teacher })] : null,
        s.teacherEmail ? [el('dt', { text: 'Correo' }), el('dd', null, el('a', { href: 'mailto:' + s.teacherEmail, text: s.teacherEmail }))] : null,
        s.officeHours ? [el('dt', { text: 'Tutorías' }), el('dd', { text: s.officeHours })] : null
      ]) : el('p', { class: 'muted', text: 'Sin datos del profesorado.' })
    });

    const bytes = docs.reduce(function (n, d) { return n + d.size; }, 0);
    const materials = ui.card({
      title: 'Materiales', icon: 'folder',
      action: ui.link(href(s.id, 'documentos'), 'Ver todo', 'card__link'),
      body: el('div', null, [
        el('div', { class: 'mini-stats' }, [
          el('a', { class: 'mini-stat', href: href(s.id, 'documentos') }, [el('strong', { text: String(docs.length) }), el('span', { text: docs.length === 1 ? 'documento' : 'documentos' })]),
          el('a', { class: 'mini-stat', href: href(s.id, 'apuntes') }, [el('strong', { text: String(notes.length) }), el('span', { text: notes.length === 1 ? 'apunte' : 'apuntes' })]),
          el('div', { class: 'mini-stat' }, [el('strong', { text: U.fmtBytes(bytes) }), el('span', { text: 'ocupan' })])
        ]),
        docs.length ? el('div', { class: 'rows rows--tight' }, docs.slice(0, 4).map(function (d) { return UOS.feature.documents.row(d, { compact: true }); })) : null,
        ui.button('Subir documentos', { icon: 'upload', size: 'sm', onClick: function () { UOS.feature.documents.upload(s.id); } })
      ])
    });

    const gs = UOS.feature.grades.summary(s.id);
    const hasScheme = s.evaluation.length > 0;
    const gradesCard = gs || hasScheme || g ? ui.card({
      title: 'Calificaciones', icon: 'award',
      action: ui.link(href(s.id, 'notas'), hasScheme ? 'Ver notas' : 'Calculadora', 'card__link'),
      body: gs ? el('div', { class: 'grade-summary' }, [
        el('p', { class: 'grade-summary__avg', text: U.fmtNum(gs.value, 2) }),
        el('p', { class: 'muted', text: gs.detail }),
        gs.need ? el('p', { class: 'small', text: gs.need }) : null
      ]) : el('p', { class: 'muted', text: 'Aún no hay notas.' })
    }) : null;

    const description = s.description ? ui.card({ title: 'Descripción', icon: 'info', body: el('p', { class: 'prewrap', text: s.description }) }) : null;

    return el('div', { class: 'overview' }, [
      el('div', { class: 'overview__main' }, [progress, UOS.feature.study.subjectCard(s), upcomingCard, description]),
      el('div', { class: 'overview__side' }, [teacher, UOS.feature.attendance.card(s), UOS.feature.course.attemptsCard(s), UOS.feature.repeat.reuseCard(s), materials, gradesCard])
    ]);
  }

  UOS.views.subject = {
    nav: 'subjects',
    title: function (p) { const s = S.subject(p.id); return s ? s.name : 'No encontrada'; },
    render: function (p) {
      const s = S.subject(p.id);
      if (!s) return UOS.views.notFound.render();
      const tab = TABS.some(function (t) { return t.id === p.tab; }) ? p.tab : 'resumen';
      const hex = U.colorHex(s.color);
      const counts = {
        temas: S.units(s.id).length, documentos: S.documents(s.id).length,
        apuntes: S.notes(s.id).length, evaluaciones: S.assessments(s.id).length
      };

      const facts = ui.facts(s);
      const head = ui.pageHead({
        back: { href: '#/asignaturas', label: 'Asignaturas' },
        color: hex,
        eyebrow: el('span', { class: 'page-head__eyebrow' }, [ui.dot(hex), el('span', { text: 'Asignatura' }), s.archived ? ui.badge('Archivada') : UOS.feature.course.badge(s)]),
        title: s.name,
        subtitle: facts || s.teacher ? [facts, s.teacher ? el('span', { class: 'page-head__who' }, [I.get('user', 14), el('span', { text: s.teacher })]) : null] : null,
        actions: [
          s.archived ? null : ui.button('Estudiar', { icon: 'stopwatch', kind: 'primary', onClick: function () { UOS.feature.study.openStart({ subjectId: s.id }); } }),
          ui.button('Editar', { icon: 'edit', onClick: function () { openForm(s.id); } }),
          ui.iconButton('more', 'Más acciones', function (ev) {
            ui.menu(ev.currentTarget, [
              { label: 'Registrar sesión de estudio', icon: 'clock', onClick: function () { UOS.feature.study.openForm(null, { subjectId: s.id }); } },
              S.recordOf(s.id)
                ? { label: 'Ver en el expediente', icon: 'cap', onClick: function () { UOS.router.go('expediente'); } }
                : { label: 'Pasar al expediente', icon: 'cap', onClick: function () { UOS.feature.transcript.fromSubject(s.id); } },
              { label: 'Medias de trabajos, asistencia y examen', icon: 'award', onClick: function () { UOS.feature.averages.open(s.id); } },
              { label: 'Convocatorias gastadas', icon: 'flag', onClick: function () { UOS.feature.repeat.openCalls(s.id); } },
              { label: 'Material del curso pasado', icon: 'folder', onClick: function () { UOS.feature.repeat.openReuse(s.id); } },
              { label: 'La repito: añadir curso anterior', icon: 'refresh', onClick: function () { UOS.feature.averages.openAttempt(s.id); } },
              'sep',
              { label: s.archived ? 'Recuperar de archivadas' : 'Archivar', icon: 'archiveBox', onClick: function () { toggleArchive(s.id); } },
              'sep',
              { label: 'Eliminar asignatura', icon: 'trash', danger: true, onClick: function () { confirmDelete(s.id); } }
            ]);
          }, { kind: 'secondary' })
        ]
      });

      const tabs = el('nav', { class: 'tabs', 'aria-label': 'Secciones de la asignatura' }, TABS.map(function (t) {
        return el('a', {
          class: 'tab' + (t.id === tab ? ' is-active' : ''), href: href(s.id, t.id),
          'aria-current': t.id === tab ? 'page' : null
        }, [el('span', { text: t.name }), counts[t.id] ? el('span', { class: 'tab__count', text: String(counts[t.id]) }) : null]);
      }));

      let panel;
      if (tab === 'temas') panel = UOS.feature.topics.renderTab(s);
      else if (tab === 'documentos') panel = UOS.feature.documents.renderTab(s);
      else if (tab === 'apuntes') panel = UOS.feature.notes.renderTab(s);
      else if (tab === 'evaluaciones') panel = UOS.feature.assessments.renderTab(s);
      else if (tab === 'notas') panel = UOS.feature.grades.renderTab(s);
      else panel = renderOverview(s);

      return el('div', { class: 'page subject-page', style: { '--c': hex } }, [head, tabs, el('div', { class: 'tab-panel' }, panel)]);
    }
  };

  UOS.feature.subjects = { openForm, confirmDelete, toggleArchive, statusLegend, discardGuard, suggestColor };
})();
