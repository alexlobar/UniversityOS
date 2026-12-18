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

  function openForm(id) {
    const s = id ? S.subject(id) : null;
    const f = ui.form([
      { name: 'name', label: 'Nombre', required: true, placeholder: 'Ej. Cálculo II', autofocus: true, maxlength: 120 },
      { name: 'code', label: 'Código', placeholder: 'Ej. 801234', width: 'third', maxlength: 40 },
      { name: 'semester', label: 'Periodo', type: 'select', options: U.SEMESTERS, width: 'third' },
      { name: 'credits', label: 'Créditos ECTS', type: 'number', min: 0, max: 60, step: 0.5, width: 'third', inputmode: 'decimal' },
      { name: 'goalHours', label: 'Objetivo de estudio a la semana (horas)', type: 'number', min: 0.5, max: 100, step: 0.5, inputmode: 'decimal',
        hint: 'Opcional. Se compara con lo que registras con el cronómetro o a mano.' },
      { name: 'color', label: 'Color', type: 'color' },
      { type: 'heading', label: 'Profesorado' },
      { name: 'teacher', label: 'Profesor/a', width: 'half', maxlength: 120, placeholder: 'Nombre y apellidos' },
      { name: 'teacherEmail', label: 'Correo', type: 'email', width: 'half', maxlength: 160, placeholder: 'nombre@universidad.es' },
      { name: 'officeHours', label: 'Tutorías', placeholder: 'Ej. Martes 10:00–12:00, despacho 2.14', maxlength: 300 },
      { name: 'description', label: 'Descripción', type: 'textarea', rows: 3, maxlength: 4000,
        placeholder: 'De qué va, cómo se evalúa, enlaces al campus virtual…' }
    ], s ? Object.assign({}, s, { goalHours: s.weeklyGoal != null ? s.weeklyGoal / 60 : null }) : { color: suggestColor() },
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

  function metaLine(s) {
    return [s.code, s.semester ? U.nameOf(U.SEMESTERS, s.semester) : '', s.credits != null ? U.fmtNum(s.credits) + ' ECTS' : '']
      .filter(Boolean).join(' · ');
  }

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

  function subjectCard(s) {
    const c = C.subjectProgress(s.id);
    const next = C.nextAssessment(s.id);
    const hex = U.colorHex(s.color);
    return el('a', { class: 'scard', href: href(s.id), style: { '--c': hex } }, [
      el('div', { class: 'scard__head' }, [
        el('span', { class: 'scard__mark', text: (s.name.trim()[0] || '?').toUpperCase() }),
        s.archived ? ui.badge('Archivada', 'neutral') : UOS.feature.course.badge(s)
      ]),
      el('h3', { class: 'scard__name', text: s.name }),
      el('p', { class: 'scard__meta', text: metaLine(s) || ' ' }),
      el('p', { class: 'scard__teacher' }, s.teacher ? [I.get('user', 13), el('span', { text: s.teacher })] : null),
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

  /* ── Lista ───────────────────────────────────────────────── */

  UOS.views.subjects = {
    nav: 'subjects',
    title: function () { return 'Asignaturas'; },
    render: function () {
      const active = S.subjects({ archived: false });
      const archived = S.subjects({ archived: true });
      if (!archived.length) viewState.showArchived = false;
      const list = viewState.showArchived ? archived : active;
      const credits = active.reduce(function (n, s) { return n + (s.credits || 0); }, 0);

      const head = ui.pageHead({
        title: 'Asignaturas',
        subtitle: active.length
          ? U.plural(active.length, 'asignatura activa', 'asignaturas activas') + (credits ? ' · ' + U.fmtNum(credits) + ' ECTS' : '')
          : 'Todavía no hay asignaturas',
        actions: [
          active.length ? ui.button('Cerrar el curso', { icon: 'flag', title: 'Pasar las aprobadas al expediente y arrastrar las suspendidas', onClick: function () { UOS.feature.course.open(); } }) : null,
          ui.link('#/expediente', [I.get('cap', 16), el('span', { text: 'Expediente' })], 'btn btn--secondary'),
          ui.button('Nueva asignatura', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })
        ]
      });

      const filter = archived.length ? el('div', { class: 'seg seg--tabs', role: 'tablist' }, [
        [false, 'Activas', active.length], [true, 'Archivadas', archived.length]
      ].map(function (x) {
        return el('button', {
          type: 'button', class: 'seg__btn' + (viewState.showArchived === x[0] ? ' is-on' : ''), role: 'tab',
          'aria-selected': String(viewState.showArchived === x[0]),
          on: { click: function () { viewState.showArchived = x[0]; UOS.router.refresh(); } }
        }, [x[1], el('span', { class: 'seg__count', text: String(x[2]) })]);
      })) : null;

      let body;
      if (!list.length) {
        body = ui.empty({
          icon: 'book',
          title: viewState.showArchived ? 'No hay asignaturas archivadas' : 'Empieza añadiendo tus asignaturas',
          text: 'Cada asignatura tiene sus temas, documentos, apuntes y evaluaciones.',
          actions: [ui.button('Nueva asignatura', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })]
        });
      } else {
        body = el('div', { class: 'scard-grid' }, list.map(subjectCard));
      }
      return el('div', { class: 'page' }, [head, filter, body]);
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
      el('div', { class: 'overview__side' }, [teacher, UOS.feature.attendance.card(s), UOS.feature.course.attemptsCard(s), materials, gradesCard])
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
      const meta = metaLine(s);

      const head = ui.pageHead({
        back: { href: '#/asignaturas', label: 'Asignaturas' },
        color: hex,
        eyebrow: el('span', { class: 'page-head__eyebrow' }, [ui.dot(hex), el('span', { text: meta || 'Asignatura' }), s.archived ? ui.badge('Archivada') : UOS.feature.course.badge(s)]),
        title: s.name,
        subtitle: s.teacher ? [I.get('user', 14), el('span', { text: s.teacher })] : null,
        actions: [
          s.archived ? null : ui.button('Estudiar', { icon: 'stopwatch', kind: 'primary', onClick: function () { UOS.feature.study.openStart({ subjectId: s.id }); } }),
          ui.button('Editar', { icon: 'edit', onClick: function () { openForm(s.id); } }),
          ui.iconButton('more', 'Más acciones', function (ev) {
            ui.menu(ev.currentTarget, [
              { label: 'Registrar sesión de estudio', icon: 'clock', onClick: function () { UOS.feature.study.openForm(null, { subjectId: s.id }); } },
              S.recordOf(s.id)
                ? { label: 'Ver en el expediente', icon: 'cap', onClick: function () { UOS.router.go('expediente'); } }
                : { label: 'Pasar al expediente', icon: 'cap', onClick: function () { UOS.feature.transcript.fromSubject(s.id); } },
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

  UOS.feature.subjects = { openForm, confirmDelete, toggleArchive, statusLegend, metaLine, discardGuard, suggestColor };
})();
