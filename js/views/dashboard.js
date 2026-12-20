/* University OS — inicio. Todo lo que se ve sale de datos registrados por el
   usuario (ver ARQUITECTURA.md §8). Sin datos, no se pinta la tarjeta. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;

  const cap = function (t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; };

  function stat(o) {
    return el(o.href ? 'a' : 'div', { class: 'stat' + (o.tone ? ' stat--' + o.tone : ''), href: o.href || null }, [
      el('div', { class: 'stat__top' }, [el('span', { class: 'stat__label', text: o.label }), el('span', { class: 'stat__icon' }, I.get(o.icon, 15))]),
      el('div', { class: 'stat__value', text: String(o.value) }),
      el('div', { class: 'stat__sub', text: o.sub })
    ]);
  }

  function onboarding() {
    const step = function (n, title, text, action) {
      return el('li', { class: 'onboard__step' }, [
        el('span', { class: 'onboard__num', text: String(n) }),
        el('div', null, [el('p', { class: 'onboard__title', text: title }), el('p', { class: 'muted', text: text }), action || null])
      ]);
    };
    return el('section', { class: 'onboard card' }, [
      el('div', { class: 'onboard__hero' }, [
        el('span', { class: 'onboard__logo' }, I.get('cap', 26)),
        el('h2', { text: 'Tu sistema académico personal' }),
        el('p', { class: 'muted', text: 'Asignaturas, temas, documentos, apuntes y exámenes en un solo sitio. ' +
          'Todo se guarda en este dispositivo: nada sale de él.' })
      ]),
      el('ol', { class: 'onboard__steps' }, [
        step(1, 'Crea tus asignaturas', 'Con su profesorado, créditos y un color para reconocerlas.',
          ui.button('Nueva asignatura', { kind: 'primary', icon: 'plus', onClick: function () { UOS.feature.subjects.openForm(); } })),
        step(2, 'Añade el temario', 'Pega el índice de la guía docente: cada línea se convierte en un tema.'),
        step(3, 'Apunta exámenes y entregas', 'Con los temas que entran. El inicio te dirá qué estudiar primero.')
      ]),
      el('p', { class: 'onboard__foot muted' }, ['¿Vienes de otro dispositivo? ', el('a', { href: '#/ajustes', text: 'Importa tu copia en Ajustes' }), '.'])
    ]);
  }

  function nextExamCard(a) {
    const s = S.subject(a.subjectId);
    const days = U.daysFromToday(a.date);
    const cov = C.coverage(a);
    return el('section', { class: 'card hero', style: { '--c': U.colorHex(s.color) } }, [
      el('div', { class: 'hero__count' }, [
        el('span', { class: 'hero__num', text: days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : String(days) }),
        days > 1 ? el('span', { class: 'hero__unit', text: 'días' }) : null
      ]),
      el('div', { class: 'hero__body' }, [
        el('p', { class: 'hero__eyebrow', text: 'Próximo examen' }),
        el('h2', { class: 'hero__title', text: a.title }),
        el('p', { class: 'hero__meta' }, [ui.subjectChip(s, true), el('span', {
          text: cap(U.fmtDate(a.date, { long: true })) + (a.time ? ' · ' + a.time : '') + (a.place ? ' · ' + a.place : '')
        })]),
        cov.total ? el('div', { class: 'hero__cov' }, [
          ui.progressBar(cov, { thin: true }),
          el('span', { text: cov.done + ' de ' + cov.total + (cov.whole ? ' temas (todo el temario)' : ' temas del examen') + ' estudiados' })
        ]) : el('p', { class: 'hero__cov muted' }, [
          'Sin temas para medir la preparación. ',
          el('a', { href: UOS.router.subjectHref(s.id, 'temas'), text: 'Añadir temario' })
        ])
      ]),
      el('div', { class: 'hero__actions' }, [
        ui.link(UOS.router.subjectHref(s.id, 'temas'), [I.get('list', 15), el('span', { text: 'Temas' })], 'btn btn--secondary btn--sm'),
        ui.button('', { icon: 'edit', kind: 'ghost', size: 'sm', title: 'Editar examen', onClick: function () { UOS.feature.assessments.openForm(a.id); } })
      ])
    ]);
  }

  function upcomingCard() {
    const A = UOS.feature.assessments;
    const late = C.overdue();
    const next = C.upcoming({ days: 45 }).slice(0, 8);
    const rows = [];
    if (late.length) {
      rows.push(el('p', { class: 'rows__label is-warning', text: 'Fecha pasada sin marcar' }));
      late.forEach(function (a) { rows.push(A.row(a, { showSubject: true, compact: true })); });
      if (next.length) rows.push(el('p', { class: 'rows__label', text: 'Próximas' }));
    }
    next.forEach(function (a) { rows.push(A.row(a, { showSubject: true, compact: true })); });
    return ui.card({
      title: 'Próximas fechas', icon: 'calendar', meta: '45 días',
      action: ui.link('#/evaluaciones', 'Ver todas', 'card__link'),
      flush: true,
      body: rows.length ? el('div', { class: 'rows' }, rows) : ui.empty({
        compact: true, icon: 'calendar', title: 'Nada en las próximas semanas',
        actions: [ui.button('Añadir evaluación', { size: 'sm', icon: 'plus', onClick: function () { A.openForm(); } })]
      })
    });
  }

  function queueCard(hasUnits) {
    const q = C.studyQueue(6);
    let body;
    if (q.length) {
      body = el('div', { class: 'queue' }, q.map(function (x) {
        const u = x.unit, s = S.subject(u.subjectId), a = x.assessment;
        return el('div', { class: 'queue__item' }, [
          ui.statusButton(u, function (st) { S.setUnitStatus(u.id, st); }),
          el('button', { type: 'button', class: 'queue__main', 'data-focus-key': 'q-' + u.id, on: { click: function () { UOS.feature.topics.openSheet(u.id); } } }, [
            el('span', { class: 'queue__title', text: u.title }),
            el('span', { class: 'queue__why' }, [
              ui.dot(U.colorHex(s.color)), el('span', { text: s.name }),
              el('span', { class: a && U.daysFromToday(a.date) <= 7 ? 'is-soon' : 'muted',
                text: a ? ' · ' + a.title + ' ' + U.relDay(a.date).toLowerCase() : ' · sin examen próximo' })
            ])
          ])
        ]);
      }));
    } else {
      body = hasUnits
        ? ui.empty({ compact: true, icon: 'check', title: 'Todos los temas están marcados como estudiados' })
        : ui.empty({ compact: true, icon: 'list', title: 'Añade el temario de tus asignaturas', text: 'Esta lista ordena tus temas pendientes según la fecha de cada examen.' });
    }
    return ui.card({ title: 'Qué estudiar ahora', icon: 'target', body: body, className: 'card--queue',
      action: ui.link('#/plan', 'Plan de estudio', 'card__link') });
  }

  function progressCard(subjects) {
    return ui.card({
      title: 'Progreso por asignatura', icon: 'list',
      action: ui.link('#/rendimiento', 'Rendimiento', 'card__link'),
      flush: true,
      body: el('div', { class: 'rows' }, subjects.map(function (s) {
        const c = C.subjectProgress(s.id);
        return el('a', { class: 'prow', href: UOS.router.subjectHref(s.id, 'temas'), style: { '--c': U.colorHex(s.color) } }, [
          el('span', { class: 'prow__name' }, [ui.dot(U.colorHex(s.color)), el('span', { text: s.name })]),
          ui.progressBar(c, { thin: true }),
          el('span', { class: 'prow__val' + (c.total ? '' : ' muted'), text: c.total ? c.done + '/' + c.total : 'Sin temas' })
        ]);
      }))
    });
  }

  function gradesCard(subjects) {
    const rows = subjects.map(function (s) { return { s: s, g: UOS.feature.grades.summary(s.id) }; }).filter(function (x) { return x.g; });
    if (!rows.length) return null;
    return ui.card({
      title: 'Calificaciones', icon: 'award', meta: 'sobre 10',
      flush: true,
      body: el('div', { class: 'rows' }, rows.map(function (x) {
        return el('a', { class: 'grow', href: UOS.router.subjectHref(x.s.id, 'notas') }, [
          el('span', { class: 'grow__main' }, [
            el('span', { class: 'prow__name' }, [ui.dot(U.colorHex(x.s.color)), el('span', { text: x.s.name })]),
            el('span', { class: 'grow__detail muted', text: x.g.detail }),
            x.g.need ? el('span', { class: 'grow__detail', text: x.g.need }) : null
          ]),
          el('strong', { class: 'grow__avg' + (x.g.value < 5 ? ' is-low' : ''), text: U.fmtNum(x.g.value, 2) })
        ]);
      }))
    });
  }

  /** Solo aparece cuando ya hay alguna sesión registrada (nunca un gráfico de ceros por defecto). */
  function weekCard() {
    const w = C.studyWeek();
    if (!w) return null;
    const St = UOS.feature.study;
    return ui.card({
      title: 'Estudio esta semana', icon: 'clock',
      action: [
        ui.iconButton('plus', 'Registrar sesión a mano', function () { St.openForm(); }, { size: 'sm' }),
        ui.link('#/calendario/semana', 'Ver semana', 'card__link')
      ],
      body: el('div', null, [
        St.weekSummary(w),
        w.total ? St.weekChart(w) : el('p', { class: 'muted', text: 'Aún no has registrado estudio esta semana. Usa «Estudiar» para medirlo, o registra a mano lo que ya hayas hecho.' }),
        w.total ? St.weekSubjects(w, 5) : null
      ])
    });
  }

  function newMenu(ev) {
    ui.menu(ev.currentTarget, [
      { label: 'Evaluación', icon: 'exam', onClick: function () { UOS.feature.assessments.openForm(); } },
      { label: 'Evento o clase', icon: 'calendar', onClick: function () { UOS.feature.calendar.openEventForm(); } },
      { label: 'Sesión de estudio', icon: 'clock', onClick: function () { UOS.feature.study.openForm(); } },
      { label: 'Asignatura', icon: 'book', onClick: function () { UOS.feature.subjects.openForm(); } }
    ]);
  }

  UOS.views.dashboard = {
    nav: 'dashboard',
    title: function () { return 'Inicio'; },
    render: function () {
      const st = S.settings();
      const subjects = C.scopedSubjects();
      const today = U.todayKey();
      const head = ui.pageHead({
        eyebrow: el('p', { class: 'page-head__eyebrow', text: cap(U.fmtDate(today, { long: true })) + (st.academicYear ? ' · Curso ' + st.academicYear : '') }),
        title: U.greeting() + (st.name ? ', ' + st.name : ''),
        actions: subjects.length ? [
          ui.button('', { icon: 'search', title: 'Buscar', className: 'only-narrow', onClick: function () { UOS.feature.search.open(); } }),
          ui.button('', { icon: 'sliders', title: 'Personalizar el inicio', onClick: openCustomize }),
          ui.button('Nuevo', { icon: 'plus', title: 'Añadir evaluación, evento, sesión o asignatura', onClick: newMenu }),
          S.timer()
            ? ui.button('Terminar sesión', { icon: 'check', kind: 'primary', onClick: function () { UOS.feature.study.openStop(); } })
            : ui.button('Estudiar', { icon: 'stopwatch', kind: 'primary', onClick: function () { UOS.feature.study.openStart(); } })
        ] : null
      });
      if (!subjects.length && S.subjects({ archived: false }).length) {
        return el('div', { class: 'page' }, [head, UOS.feature.scope.bar(), el('div', { class: 'card' }, ui.empty({ icon: 'sliders', title: 'Ninguna asignatura con este filtro', text: 'Cambia el periodo o el curso, o pulsa «Ver todo».' }))]);
      }
      if (!subjects.length) return el('div', { class: 'page' }, [head, onboarding()]);

      const units = [];
      subjects.forEach(function (s) { units.push.apply(units, S.units(s.id)); });
      const c = C.unitCounts(units);
      const credits = subjects.reduce(function (n, s) { return n + (s.credits || 0); }, 0);
      const exams30 = C.upcoming({ group: 'exam', days: 30 });
      const tasks = C.upcoming({ group: 'task' });
      const lateTasks = C.overdue({ group: 'task' });
      const nextExam = C.upcoming({ group: 'exam' })[0] || null;

      const layout = dashLayout();
      const shown = function (id) { return !layout.some(function (c) { return c.id === id && c.hidden; }); };
      const stats = !shown('stats') ? null : el('div', { class: 'stats' }, [
        stat({ label: 'Asignaturas', icon: 'book', href: '#/asignaturas', value: subjects.length,
          sub: credits ? U.fmtNum(credits) + ' ECTS en curso' : 'activas' }),
        stat({ label: 'Exámenes · 30 días', icon: 'exam', href: '#/evaluaciones', value: exams30.length,
          tone: exams30[0] && U.daysFromToday(exams30[0].date) <= 7 ? 'warning' : null,
          sub: exams30[0] ? 'El próximo ' + U.relDay(exams30[0].date).toLowerCase() : 'Ninguno a la vista' }),
        stat({ label: 'Entregas pendientes', icon: 'flag', href: '#/evaluaciones', value: tasks.length + lateTasks.length,
          tone: lateTasks.length ? 'danger' : null,
          sub: lateTasks.length ? U.plural(lateTasks.length, 'con fecha pasada', 'con fecha pasada') : tasks[0] ? 'La próxima ' + U.relDay(tasks[0].date).toLowerCase() : 'Todo al día' }),
        stat({ label: 'Temas estudiados', icon: 'list', value: c.total ? U.pct(c.pct) : '—',
          sub: c.total ? c.done + ' de ' + c.total + ' · ' + c.pending + ' sin empezar' : 'Añade temas para medirlo' })
      ]);

      // Cada tarjeta, en el orden elegido: en pantallas anchas va a su columna; en el móvil,
      // una debajo de otra en ese mismo orden (CSS order).
      const build = {
        backup: backupCard,
        nextExam: function () { return nextExam ? nextExamCard(nextExam) : null; },
        today: function () { return UOS.feature.plan.todayCard(); },
        queue: function () { return queueCard(units.length > 0); },
        upcoming: upcomingCard,
        week: weekCard,
        progress: function () { return progressCard(subjects); },
        attendance: function () { return UOS.feature.attendance.dashCard(); },
        weak: function () { return UOS.feature.performance.weakCard(); },
        goals: function () { return UOS.feature.plan.goalsCard(); },
        grades: function () { return gradesCard(subjects); }
      };
      const main = [], side = [];
      let n = 0;
      layout.forEach(function (c) {
        if (c.hidden || !build[c.id]) return;
        const node = build[c.id]();
        if (!node) return;
        node.style.setProperty('order', String(++n));
        (c.col === 'side' ? side : main).push(node);
      });

      return el('div', { class: 'page dash' }, [
        head,
        UOS.feature.scope.bar(),
        stats,
        el('div', { class: 'dash__grid' }, [
          el('div', { class: 'dash__col dash__col--main' }, main),
          el('div', { class: 'dash__col dash__col--side' }, side)
        ]),
        n ? null : el('p', { class: 'muted small', text: 'Has ocultado todas las tarjetas del inicio. Vuelve a ponerlas con el botón de personalizar, arriba.' })
      ]);
    }
  };

  /* ── Recordatorio de copia ───────────────────────────────── */

  /** Sale solo cuando toca (Ajustes → Copias: cada 7, 14 o 30 días) y hasta que guardas una. */
  function backupCard() {
    const st = S.settings();
    if (!st.backupEveryDays || !S.counts().subjects) return null;
    const days = st.lastBackupAt ? Math.floor((Date.now() - st.lastBackupAt) / 86400000) : null;
    if (days != null && days < st.backupEveryDays) return null;
    return el('section', { class: 'card backup-nag' }, [
      el('span', { class: 'backup-nag__icon' }, I.get('shield', 20)),
      el('div', { class: 'backup-nag__text' }, [
        el('strong', { text: days == null ? 'Aún no has guardado ninguna copia' : 'Hace ' + U.plural(days, 'día', 'días') + ' de tu última copia' }),
        el('p', { class: 'small muted', text: 'Tus datos solo están en este dispositivo. Guarda una copia (en el móvil puedes mandarla a Drive) por si se borra el navegador o cambias de móvil.' })
      ]),
      el('div', { class: 'backup-nag__btns' }, [
        ui.button('Guardar copia', { kind: 'primary', size: 'sm', icon: 'download', onClick: function () { UOS.feature.settings.saveCopy(); } }),
        ui.link('#/ajustes', 'Cada ' + st.backupEveryDays + ' días · cambiar', 'small muted')
      ])
    ]);
  }

  /* ── Personalizar el inicio ──────────────────────────────── */

  /** Las tarjetas en el orden elegido (las cifras, siempre arriba), y cuáles están ocultas. */
  function dashLayout() {
    const d = S.settings().dash;
    const all = U.DASH_CARDS.map(function (c) { return c.id; });
    const ids = ['stats'].concat(d.order.filter(function (id) { return id !== 'stats'; }),
      all.filter(function (id) { return id !== 'stats' && d.order.indexOf(id) < 0; }));
    return ids.map(function (id) {
      const c = U.byId(U.DASH_CARDS, id);
      return { id: c.id, name: c.name, col: c.col, hidden: d.hidden.indexOf(id) > -1 };
    });
  }

  function openCustomize() {
    const save = function (order, hidden) { S.updateSettings({ dash: { order: order, hidden: hidden } }); };
    const COL = { top: 'Arriba', main: 'Columna principal', side: 'Columna derecha' };
    ui.modal({
      title: 'Personalizar el inicio', size: 'sm', live: true,
      body: function () {
        const L = dashLayout();
        const order = L.map(function (c) { return c.id; }).filter(function (id) { return id !== 'stats'; });
        const hidden = L.filter(function (c) { return c.hidden; }).map(function (c) { return c.id; });
        const move = function (id, dir) {
          const i = order.indexOf(id), j = i + dir;
          if (i < 0 || j < 0 || j >= order.length) return;
          const next = order.slice();
          next[i] = order[j];
          next[j] = id;
          save(next, hidden);
        };
        return el('div', { class: 'stack stack--tight' }, [
          el('p', { class: 'small muted', text: 'Elige qué tarjetas ves y en qué orden. En el móvil van una debajo de otra en este orden; en el ordenador, cada una en su columna. Las que no tienen datos no salen aunque estén marcadas.' }),
          el('div', { class: 'dcfg' }, L.map(function (c) {
            const cb = el('input', { type: 'checkbox', checked: !c.hidden, 'data-focus-key': 'dcfg-' + c.id });
            cb.addEventListener('change', function () {
              save(order, cb.checked ? hidden.filter(function (id) { return id !== c.id; }) : hidden.concat([c.id]));
            });
            const i = order.indexOf(c.id);
            return el('div', { class: 'dcfg__row' + (c.hidden ? ' is-off' : '') }, [
              el('label', { class: 'check dcfg__name' }, [cb, el('span', { class: 'check__box' }, I.get('check', 12)),
                el('span', { class: 'check__label' }, [el('span', { text: c.name }), el('span', { class: 'dcfg__col', text: COL[c.col] })])]),
              c.col === 'top' ? null : ui.iconButton('chevronUp', 'Subir «' + c.name + '»', function () { move(c.id, -1); },
                { size: 'sm', kind: 'ghost', focusKey: 'dcfg-up-' + c.id, disabled: i === 0 }),
              c.col === 'top' ? null : ui.iconButton('chevronDown', 'Bajar «' + c.name + '»', function () { move(c.id, 1); },
                { size: 'sm', kind: 'ghost', focusKey: 'dcfg-down-' + c.id, disabled: i === order.length - 1 })
            ]);
          }))
        ]);
      },
      actions: [
        { label: 'Como al principio', kind: 'ghost', icon: 'refresh', onClick: function () { save([], []); return false; } },
        { spacer: true },
        { label: 'Hecho', kind: 'primary', primary: true }
      ]
    });
  }

  UOS.feature.dashboard = { openCustomize };
})();
