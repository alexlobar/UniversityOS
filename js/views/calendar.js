/* University OS — calendario: mes (con el día elegido al lado o debajo) y
   semana (tiempo de estudio + agenda). Junta evaluaciones, eventos propios
   (clases, tutorías, días no lectivos…) y sesiones de estudio. Exporta a .ics. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const state = { selected: null, weekGrid: false };
  const cap = function (t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; };
  const monthKey = function (k) { return k.slice(0, 7); };
  const isMonth = function (m) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(m || ''); };

  /* ── Datos por día ───────────────────────────────────────── */

  function visible(sid) { const s = sid ? S.subject(sid) : null; return !sid || (s && !s.archived && UOS.calc.inScope(s)); }

  /** Lo que hay entre dos fechas (incluidas), agrupado por día. */
  function collect(from, to) {
    const days = new Map();
    const get = function (k) {
      if (!days.has(k)) days.set(k, { assessments: [], events: [], sessions: [], minutes: 0, holiday: null });
      return days.get(k);
    };
    S.assessments().forEach(function (a) {
      if (a.date && a.date >= from && a.date <= to && visible(a.subjectId)) get(a.date).assessments.push(a);
    });
    S.events().forEach(function (e) {
      if (e.date < from || e.date > to || !visible(e.subjectId)) return;
      const d = get(e.date);
      d.events.push(e);
      if (e.kind === 'holiday' && !d.holiday) d.holiday = e;
    });
    S.sessions().forEach(function (x) {
      if (x.date < from || x.date > to) return;
      const d = get(x.date);
      d.sessions.push(x);
      d.minutes += x.minutes;
    });
    days.forEach(function (d) {
      d.assessments.sort(function (a, b) { return (a.time || '').localeCompare(b.time || ''); });
    });
    return days;
  }

  /* ── Eventos ─────────────────────────────────────────────── */

  function eventTitle(e) {
    if (e.title) return e.title;
    const s = e.subjectId ? S.subject(e.subjectId) : null;
    return U.nameOf(U.EVENT_KINDS, e.kind) + (s ? ' de ' + s.name : '');
  }
  function eventTime(e) { return e.time ? e.time + (e.endTime ? '–' + e.endTime : '') : 'Todo el día'; }

  function openEventForm(id, d) {
    const e = id ? S.event(id) : null;
    d = d || {};
    let subjects = S.subjects({ archived: false });
    if (e && e.subjectId && !subjects.some(function (s) { return s.id === e.subjectId; })) {
      const es = S.subject(e.subjectId);
      if (es) subjects = subjects.concat([es]);
    }
    const subjectOpts = [{ id: '', name: 'Ninguna' }].concat(subjects.map(function (s) { return { id: s.id, name: s.name }; }));
    const date0 = e ? e.date : (d.date || U.todayKey());
    const fields = [
      { name: 'kind', label: 'Tipo', type: 'segmented', options: U.EVENT_KINDS },
      { name: 'subjectId', label: 'Asignatura', type: 'select', options: subjectOpts, width: 'half' },
      { name: 'title', label: 'Título', maxlength: 200, width: 'half', placeholder: 'Si lo dejas vacío: «Clase de …»' },
      { name: 'date', label: 'Día', type: 'date', required: true, width: 'third' },
      { name: 'time', label: 'Empieza', type: 'time', width: 'third', hint: 'Vacío: todo el día.' },
      { name: 'endTime', label: 'Termina', type: 'time', width: 'third',
        validate: function (v, all) {
          if (!v) return '';
          if (!all.time) return 'Pon también la hora de inicio.';
          return v <= all.time ? 'Tiene que ser después de la hora de inicio.' : '';
        } },
      { name: 'place', label: 'Lugar', maxlength: 160, placeholder: 'Ej. Aula 2.4 · Despacho 105 · En línea' },
      { name: 'notes', label: 'Notas', type: 'textarea', rows: 2, maxlength: 2000 }
    ];
    if (!e) {
      fields.push(
        { name: 'repeat', label: 'Repetir', type: 'toggle', toggleLabel: 'Cada semana, el mismo día', width: 'half' },
        { name: 'until', label: 'Hasta el', type: 'date', width: 'half',
          validate: function (v, all) {
            if (!all.repeat) return '';
            if (!v) return 'Elige hasta cuándo se repite.';
            if (v <= all.date) return 'Tiene que ser después del primer día.';
            return Math.floor(U.daysBetween(all.date, v) / 7) + 1 > 60 ? 'Como mucho 60 semanas seguidas.' : '';
          } }
      );
    }
    const form = ui.form(fields, e ? Object.assign({}, e, { subjectId: e.subjectId || '' }) : {
      kind: d.kind || 'class', subjectId: d.subjectId || '', date: date0, time: '', endTime: '', repeat: false, until: ''
    }, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v, api) {
        if (name === 'repeat') api.show('until', v.repeat);
        if (name === 'kind' && v.kind === 'holiday') { api.setValue('time', ''); api.setValue('endTime', ''); }
      }
    });
    form.show('until', false);

    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      const data = {
        kind: v.kind, subjectId: v.subjectId || null, title: v.title, date: v.date,
        time: v.time, endTime: v.endTime, place: v.place, notes: v.notes
      };
      if (e) {
        const rec = S.saveEvent(Object.assign({ id: e.id }, data));
        if (rec) ui.toast('Evento guardado', { type: 'success' });
        return !!rec;
      }
      if (v.repeat) {
        const recs = S.addEventSeries(data, v.until);
        if (recs.length) {
          ui.toast(U.plural(recs.length, 'evento añadido', 'eventos añadidos') + ' (cada semana hasta el ' + U.fmtDate(recs[recs.length - 1].date) + ')', {
            type: 'success', action: { label: 'Deshacer', onClick: function () { S.deleteMany('events', recs.map(function (r) { return r.id; })); } }
          });
        }
        return recs.length > 0;
      }
      const rec = S.saveEvent(data);
      if (rec) ui.toast('Evento añadido', { type: 'success' });
      return !!rec;
    }

    const inSeries = e && e.seriesId ? S.events().filter(function (x) { return x.seriesId === e.seriesId; }).length : 0;
    // Una clase de una asignatura: apuntar (o quitar) la falta de ese día.
    const Att = UOS.feature.attendance;
    const classOf = e && e.kind === 'class' && e.subjectId && S.subject(e.subjectId) ? e : null;
    const absent = classOf ? Att.absentOn(e.subjectId, e.date) : null;
    const m = ui.modal({
      title: e ? 'Editar evento' : 'Nuevo evento',
      subtitle: inSeries > 1 ? 'Se repite cada semana (' + inSeries + ' días): los cambios solo afectan a este.' : null,
      body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [
        e ? { label: 'Eliminar', kind: 'danger-ghost', icon: 'trash', onClick: function () { removeEvent(e.id, function () { m.close(true); }); return false; } } : null,
        classOf ? { label: absent ? 'Quitar la falta' : 'No fui', kind: 'ghost', icon: absent ? 'check' : 'x',
          onClick: function () { Att.toggleClass(classOf); m.close(true); return false; } } : null,
        { spacer: true },
        { label: 'Cancelar', kind: 'ghost' },
        { label: e ? 'Guardar' : 'Añadir', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  function undoToast(recs) {
    if (!recs.length) return;
    ui.toast(recs.length === 1 ? 'Evento eliminado' : U.plural(recs.length, 'evento eliminado', 'eventos eliminados'), {
      action: { label: 'Deshacer', onClick: function () { S.restoreMany('events', recs); } }
    });
  }

  /** Si es de una serie, pregunta si borrar solo ese día o también los siguientes. */
  function removeEvent(id, done) {
    const e = S.event(id);
    if (!e) return;
    const later = e.seriesId ? S.events().filter(function (x) { return x.seriesId === e.seriesId && x.date >= e.date; }) : [];
    if (later.length <= 1) {
      undoToast(S.deleteMany('events', [id]));
      if (done) done();
      return;
    }
    const dlg = ui.modal({
      title: 'Eliminar evento', size: 'sm',
      body: el('p', { text: '«' + eventTitle(e) + '» se repite cada semana. ¿Qué quieres eliminar?' }),
      actions: [
        { label: 'Cancelar', kind: 'ghost' },
        { spacer: true },
        { label: 'Solo este día', kind: 'secondary', onClick: function () { undoToast(S.deleteMany('events', [id])); if (done) done(); } },
        { label: 'Este y los ' + (later.length - 1) + ' siguientes', kind: 'danger', primary: true, onClick: function () {
          undoToast(S.deleteMany('events', later.map(function (x) { return x.id; })));
          if (done) done();
        } }
      ]
    });
    return dlg;
  }

  function eventRow(e) {
    const s = e.subjectId ? S.subject(e.subjectId) : null;
    const KIND_TONE = { class: 'neutral', tutoring: 'info', holiday: 'warning', other: 'neutral' };
    return el('button', { type: 'button', class: 'erow erow--' + e.kind + (s ? ' erow--subject' : ''), style: s ? { '--c': U.colorHex(s.color) } : null,
      'data-focus-key': 'ev-' + e.id, on: { click: function () { openEventForm(e.id); } } }, [
      el('span', { class: 'erow__time', text: eventTime(e) }),
      el('span', { class: 'erow__main' }, [
        el('span', { class: 'erow__title' }, [
          el('span', { class: 'erow__name', text: eventTitle(e) }),
          ui.badge(U.nameOf(U.EVENT_KINDS, e.kind), KIND_TONE[e.kind] || 'neutral')
        ]),
        el('span', { class: 'erow__meta' }, [
          s ? ui.subjectChip(s) : null,
          e.kind === 'class' && s && UOS.feature.attendance.absentOn(s.id, e.date) ? ui.badge('Falté', 'warning') : null,
          e.place ? el('span', { text: e.place }) : null,
          e.seriesId ? el('span', { class: 'erow__series', title: 'Se repite cada semana' }, I.get('refresh', 12)) : null
        ])
      ])
    ]);
  }

  /* ── Exportar ────────────────────────────────────────────── */

  function openExport() {
    const form = ui.form([
      { name: 'range', label: 'Qué fechas', type: 'segmented', options: [{ id: 'future', name: 'De hoy en adelante' }, { id: 'all', name: 'Todas' }] },
      { name: 'assessments', type: 'toggle', toggleLabel: 'Exámenes y entregas' },
      { name: 'events', type: 'toggle', toggleLabel: 'Clases, tutorías y otros eventos' }
    ], { range: 'future', assessments: true, events: true });
    ui.modal({
      title: 'Exportar al calendario', size: 'sm',
      subtitle: 'Un archivo .ics que puedes importar en Google Calendar, Outlook o el calendario del móvil.',
      body: el('div', { class: 'stack' }, [
        form.node,
        el('p', { class: 'muted small', text: 'Es una copia: si luego cambias algo aquí, vuelve a exportar. Las evaluaciones con hora no llevan hora de fin, porque la app no sabe cuánto duran.' })
      ]),
      actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Descargar .ics', kind: 'primary', icon: 'download', primary: true, onClick: function () {
        const v = form.get();
        const from = v.range === 'future' ? U.todayKey() : '0000-00-00';
        const items = [];
        if (v.assessments) {
          S.assessments().forEach(function (a) {
            if (!a.date || a.date < from || !visible(a.subjectId)) return;
            const s = S.subject(a.subjectId);
            const type = U.nameOf(U.ASSESSMENT_TYPES, a.type);
            items.push({
              uid: 'a-' + a.id, date: a.date, time: a.time, title: a.title + (s ? ' · ' + s.name : ''), place: a.place, category: type,
              description: [type, a.weight != null ? U.fmtNum(a.weight) + ' % de la nota' : '', a.notes].filter(Boolean).join('\n')
            });
          });
        }
        if (v.events) {
          S.events().forEach(function (e) {
            if (e.date < from || !visible(e.subjectId)) return;
            items.push({
              uid: 'e-' + e.id, date: e.date, time: e.time, endTime: e.endTime, title: eventTitle(e), place: e.place,
              description: e.notes, category: U.nameOf(U.EVENT_KINDS, e.kind), transparent: e.kind === 'holiday'
            });
          });
        }
        if (!items.length) { ui.toast('No hay nada que exportar con esa selección', { type: 'error' }); return false; }
        const text = UOS.ics.build(items, 'University OS');
        ui.downloadBlob(new Blob([text], { type: 'text/calendar;charset=utf-8' }), 'university-os-calendario-' + U.todayKey() + '.ics');
        ui.toast(U.plural(items.length, 'fecha exportada', 'fechas exportadas'), { type: 'success' });
      } }]
    });
  }

  /* ── Piezas comunes ──────────────────────────────────────── */

  function addMenu(anchor, k) {
    const past = k <= U.todayKey();
    ui.menu(anchor, [
      { label: 'Evento o clase', icon: 'calendar', onClick: function () { openEventForm(null, { date: k }); } },
      { label: 'Evaluación', icon: 'exam', onClick: function () { UOS.feature.assessments.openForm(null, { date: k }); } },
      past ? { label: 'Sesión de estudio', icon: 'clock', onClick: function () { UOS.feature.study.openForm(null, { date: k }); } } : null
    ]);
  }

  /** Lo de un día: evaluaciones, eventos y estudio. */
  function dayContent(k, d, o) {
    o = o || {};
    const A = UOS.feature.assessments, St = UOS.feature.study;
    const parts = [];
    if (d && d.assessments.length) parts.push(el('div', { class: 'rows rows--tight' }, d.assessments.map(function (a) { return A.row(a, { showSubject: true, compact: true }); })));
    if (d && d.events.length) parts.push(el('div', { class: 'rows rows--tight' }, d.events.map(eventRow)));
    if (d && d.sessions.length) {
      parts.push(el('div', { class: 'day-study' }, [
        el('p', { class: 'rows__label', text: 'Estudio · ' + U.fmtMinutes(d.minutes) }),
        el('div', { class: 'rows rows--tight' }, d.sessions.map(function (x) { return St.row(x, { showSubject: true, hideDate: true }); }))
      ]));
    }
    if (!parts.length) return o.compact ? el('p', { class: 'day-empty', text: 'Nada' }) : el('p', { class: 'muted small day-empty', text: 'Nada este día.' });
    return el('div', { class: 'stack stack--tight' }, parts);
  }

  function modeSwitch(mode) {
    return el('div', { class: 'seg seg--tabs cal-mode', role: 'tablist' }, [
      ['month', 'Mes', '#/calendario'], ['week', 'Semana', '#/calendario/semana']
    ].map(function (x) {
      return el('a', { href: x[2], role: 'tab', class: 'seg__btn' + (mode === x[0] ? ' is-on' : ''), 'aria-selected': String(mode === x[0]) }, x[1]);
    }));
  }

  function head(mode) {
    return ui.pageHead({
      title: 'Calendario',
      actions: [
        ui.button('Pegar horario', { icon: 'list', title: 'Convertir tu horario de clases en clases semanales', onClick: function () { UOS.feature.timetable.open(); } }),
        ui.button('Exportar', { icon: 'download', title: 'Exportar a otro calendario (.ics)', onClick: openExport }),
        ui.button('Nuevo evento', { icon: 'plus', kind: 'primary', onClick: function () { openEventForm(null, { date: mode === 'month' && state.selected ? state.selected : U.todayKey() }); } })
      ]
    });
  }

  function navBar(prevHref, title, nextHref, todayHref, isCurrent, mode) {
    return el('div', { class: 'cal-bar' }, [
      el('div', { class: 'cal-bar__nav' }, [
        ui.link(prevHref, I.get('chevronLeft', 16), 'btn btn--ghost btn--icon btn--sm'),
        ui.link(nextHref, I.get('chevronRight', 16), 'btn btn--ghost btn--icon btn--sm'),
        el('h2', { class: 'cal-bar__title', text: title }),
        isCurrent ? null : ui.link(todayHref, 'Hoy', 'btn btn--secondary btn--sm')
      ]),
      modeSwitch(mode)
    ]);
  }

  /* ── Mes ─────────────────────────────────────────────────── */

  function monthView(params) {
    const today = U.todayKey();
    const m = isMonth(params.month) ? params.month : monthKey(today);
    const first = m + '-01';
    if (!state.selected || monthKey(state.selected) !== m) state.selected = monthKey(today) === m ? today : first;
    const gridStart = U.weekStart(first);
    const cells = [];
    for (let i = 0; i < 42; i++) cells.push(U.addDays(gridStart, i));
    // Se quitan las semanas que no tocan el mes (meses de 4 o 5 filas).
    while (cells.length > 35 && monthKey(cells[cells.length - 7]) !== m) cells.splice(cells.length - 7, 7);
    const data = collect(cells[0], cells[cells.length - 1]);

    const d0 = U.fromKey(first);
    const title = cap(U.MONTHS[d0.getMonth()]) + ' ' + d0.getFullYear();
    const prev = monthKey(U.addDays(first, -1));
    const next = monthKey(U.addDays(first, 32));

    const grid = el('div', { class: 'month', role: 'grid', 'aria-label': title }, [
      el('div', { class: 'month__head', role: 'row' }, U.WEEK_SHORT.map(function (w) { return el('span', { role: 'columnheader', text: w }); }))
    ].concat([el('div', { class: 'month__cells' }, cells.map(function (k) {
      const d = data.get(k);
      const dt = U.fromKey(k);
      const items = [];
      if (d) {
        d.assessments.forEach(function (a) { items.push({ c: U.colorHex((S.subject(a.subjectId) || {}).color), t: (a.time ? a.time + ' ' : '') + a.title, strong: true, done: a.status === 'done' }); });
        d.events.forEach(function (e) {
          if (e.kind === 'holiday') return;
          const s = e.subjectId ? S.subject(e.subjectId) : null;
          items.push({ c: s ? U.colorHex(s.color) : null, t: (e.time ? e.time + ' ' : '') + eventTitle(e) });
        });
      }
      const shown = items.slice(0, 3);
      const more = items.length - shown.length;
      const label = U.WEEKDAYS[dt.getDay()] + ' ' + U.fmtDate(k) + (items.length ? ': ' + U.plural(items.length, 'cosa', 'cosas') : '') + (d && d.minutes ? ', ' + U.fmtMinutes(d.minutes) + ' de estudio' : '');
      return el('button', {
        type: 'button', role: 'gridcell', 'aria-label': label, 'aria-selected': String(k === state.selected), 'data-focus-key': 'day-' + k,
        class: 'mcell' + (monthKey(k) !== m ? ' is-out' : '') + (k === today ? ' is-today' : '') + (k === state.selected ? ' is-selected' : '') + (d && d.holiday ? ' is-holiday' : ''),
        on: { click: function () { state.selected = k; UOS.router.refresh(); } }
      }, [
        el('span', { class: 'mcell__num', text: String(dt.getDate()) }),
        d && d.holiday ? el('span', { class: 'mcell__holiday', text: eventTitle(d.holiday) }) : null,
        el('span', { class: 'mcell__items' }, shown.map(function (x) {
          return el('span', { class: 'mpill' + (x.strong ? ' is-strong' : '') + (x.done ? ' is-done' : ''), style: x.c ? { '--c': x.c } : null }, [
            el('span', { class: 'mpill__dot' }), el('span', { class: 'mpill__text', text: x.t })
          ]);
        }).concat(more > 0 ? [el('span', { class: 'mpill mpill--more', text: '+' + more })] : [])),
        d && d.minutes ? el('span', { class: 'mcell__study', title: U.fmtMinutes(d.minutes) + ' de estudio', text: U.fmtMinutes(d.minutes) }) : null
      ]);
    }))]));

    const sel = state.selected;
    const selD = U.fromKey(sel);
    const panel = el('section', { class: 'card day-panel' }, [
      el('div', { class: 'day-panel__head' }, [
        el('div', null, [
          el('h3', { class: 'day-panel__title', text: cap(U.WEEKDAYS[selD.getDay()]) + ' ' + selD.getDate() }),
          el('p', { class: 'muted small', text: sel === today ? 'Hoy' : U.relDay(sel) })
        ]),
        ui.button('Añadir', { icon: 'plus', size: 'sm', onClick: function (ev) { addMenu(ev.currentTarget, sel); } })
      ]),
      dayContent(sel, data.get(sel))
    ]);

    return el('div', { class: 'page' }, [
      head('month'),
      UOS.feature.scope.bar(),
      navBar('#/calendario/' + prev, title, '#/calendario/' + next, '#/calendario', m === monthKey(today), 'month'),
      el('div', { class: 'cal-layout' }, [el('div', { class: 'card month-card' }, grid), panel])
    ]);
  }

  /* ── Semana en horario (rejilla por horas) ───────────────── */

  const HOUR_PX = 48;
  const toMin = function (t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); };

  /** Rejilla de lunes a viernes (y fin de semana si tiene algo) con cada cosa a su hora. */
  function timeGrid(start, data, today) {
    const days = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      const k = U.addDays(start, i);
      const d = data.get(k);
      const timed = [], allDay = [];
      if (d) {
        d.events.forEach(function (e) {
          const s = e.subjectId ? S.subject(e.subjectId) : null;
          const x = { kind: e.kind, title: eventTitle(e), place: e.place, c: s ? U.colorHex(s.color) : null, open: function () { openEventForm(e.id); } };
          if (e.time) { x.a = toMin(e.time); x.b = e.endTime ? toMin(e.endTime) : x.a + 60; x.label = eventTime(e); timed.push(x); } else allDay.push(x);
        });
        d.assessments.forEach(function (a) {
          const s = S.subject(a.subjectId);
          const x = { kind: 'assessment', title: a.title, place: a.place, c: s ? U.colorHex(s.color) : null, done: a.status === 'done',
            open: function () { UOS.feature.assessments.openForm(a.id); } };
          if (a.time) { x.a = toMin(a.time); x.b = x.a + 60; x.label = a.time; timed.push(x); } else allDay.push(x);
        });
      }
      return { k: k, i: i, timed: timed, allDay: allDay, holiday: d && d.holiday };
    }).filter(function (d) { return d.i < 5 || d.timed.length || d.allDay.length; });

    let h0 = 8, h1 = 20;
    days.forEach(function (d) { d.timed.forEach(function (x) { h0 = Math.min(h0, Math.floor(x.a / 60)); h1 = Math.max(h1, Math.ceil(x.b / 60)); }); });
    h1 = Math.min(24, h1);
    const height = (h1 - h0) * HOUR_PX;

    // Lo que se solapa va en carriles, uno al lado del otro.
    days.forEach(function (d) {
      d.timed.sort(function (x, y) { return x.a - y.a || y.b - x.b; });
      const lanes = [];
      d.timed.forEach(function (x) {
        let l = lanes.findIndex(function (end) { return end <= x.a; });
        if (l < 0) { l = lanes.length; lanes.push(0); }
        lanes[l] = x.b; x.lane = l;
      });
      d.lanes = Math.max(1, lanes.length);
    });

    const block = function (x, d) {
      const top = (x.a - h0 * 60) / 60 * HOUR_PX, h = Math.max(22, (x.b - x.a) / 60 * HOUR_PX - 2);
      return el('button', {
        type: 'button', class: 'tblock tblock--' + x.kind + (x.done ? ' is-done' : ''), title: x.label + ' · ' + x.title + (x.place ? ' · ' + x.place : ''),
        style: { top: top + 'px', height: h + 'px', left: 'calc(' + (x.lane / d.lanes * 100) + '% + 2px)', width: 'calc(' + (100 / d.lanes) + '% - 4px)', '--c': x.c || 'var(--text-3)' },
        on: { click: x.open }
      }, [el('span', { class: 'tblock__time', text: x.label }), el('span', { class: 'tblock__title', text: x.title }), x.place && h > 50 ? el('span', { class: 'tblock__place', text: x.place }) : null]);
    };

    const hours = [];
    for (let h = h0; h < h1; h++) hours.push(h);
    return el('div', { class: 'tgrid', style: { '--cols': String(days.length) } }, [
      el('div', { class: 'tgrid__corner' }),
      days.map(function (d) {
        const dt = U.fromKey(d.k);
        return el('div', { class: 'tgrid__dayhead' + (d.k === today ? ' is-today' : '') }, [
          el('span', { text: U.WEEK_SHORT[d.i] }), el('strong', { text: String(dt.getDate()) })]);
      }),
      el('div', { class: 'tgrid__corner tgrid__corner--all', text: 'Día' }),
      days.map(function (d) {
        return el('div', { class: 'tgrid__all' + (d.holiday ? ' is-holiday' : '') }, d.allDay.map(function (x) {
          return el('button', { type: 'button', class: 'tchip tchip--' + x.kind, style: x.c ? { '--c': x.c } : null, title: x.title, on: { click: x.open } }, x.title);
        }));
      }),
      el('div', { class: 'tgrid__hours', style: { height: height + 'px' } }, hours.map(function (h) {
        return el('span', { class: 'tgrid__hour', style: { top: (h - h0) * HOUR_PX + 'px' }, text: (h < 10 ? '0' : '') + h + ':00' });
      })),
      days.map(function (d) {
        return el('div', { class: 'tgrid__col' + (d.k === today ? ' is-today' : '') + (d.holiday ? ' is-holiday' : ''), style: { height: height + 'px', '--hour': HOUR_PX + 'px' } },
          d.timed.map(function (x) { return block(x, d); }));
      })
    ].flat());
  }

  /* ── Semana ──────────────────────────────────────────────── */

  function weekView(params) {
    const today = U.todayKey();
    const start = U.weekStart(U.isKey(params.date) ? params.date : today);
    const end = U.addDays(start, 6);
    const data = collect(start, end);
    const s0 = U.fromKey(start), e0 = U.fromKey(end);
    const title = s0.getMonth() === e0.getMonth()
      ? s0.getDate() + '–' + e0.getDate() + ' ' + U.MONTHS_SHORT[e0.getMonth()] + ' ' + e0.getFullYear()
      : s0.getDate() + ' ' + U.MONTHS_SHORT[s0.getMonth()] + ' – ' + e0.getDate() + ' ' + U.MONTHS_SHORT[e0.getMonth()] + ' ' + e0.getFullYear();

    const St = UOS.feature.study;
    const w = UOS.calc.studyWeek(start);
    const studyCard = ui.card({
      title: 'Tiempo de estudio', icon: 'clock',
      action: [ui.iconButton('plus', 'Registrar sesión a mano', function () { St.openForm(null, { date: start <= today && today <= end ? today : end < today ? end : today }); }, { size: 'sm' })],
      body: !w
        ? el('div', { class: 'stack stack--tight' }, [
          el('p', { class: 'muted', text: 'Aún no hay sesiones de estudio. Usa «Estudiar» (en el inicio, en cada asignatura o en la ficha de un tema) o registra a mano lo que ya hayas hecho: aquí verás las horas de cada día.' })
        ])
        : el('div', null, [
          St.weekSummary(w),
          w.total ? St.weekChart(w) : el('p', { class: 'muted', text: start > today ? 'Esta semana aún no ha empezado.' : 'Sin sesiones registradas esta semana.' }),
          w.total ? St.weekSubjects(w) : null
        ])
    });

    const agenda = el('div', { class: 'agenda' }, [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      const k = U.addDays(start, i);
      const d = data.get(k);
      const dt = U.fromKey(k);
      return el('section', { class: 'agenda__day' + (k === today ? ' is-today' : '') + (d && d.holiday ? ' is-holiday' : '') }, [
        el('div', { class: 'agenda__head' }, [
          el('span', { class: 'agenda__date' }, [
            el('strong', { text: cap(U.WEEKDAYS[dt.getDay()]) + ' ' + dt.getDate() }),
            k === today ? ui.badge('Hoy', 'accent') : null
          ]),
          ui.iconButton('plus', 'Añadir el ' + U.fmtDate(k), function (ev) { addMenu(ev.currentTarget, k); }, { size: 'sm' })
        ]),
        dayContent(k, d, { compact: true })
      ]);
    }));

    const how = el('div', { class: 'seg', role: 'tablist', 'aria-label': 'Cómo ver la semana' }, [[false, 'Agenda', 'list'], [true, 'Horario', 'columns']].map(function (x) {
      return el('button', {
        type: 'button', role: 'tab', class: 'seg__btn' + (state.weekGrid === x[0] ? ' is-on' : ''), 'aria-selected': String(state.weekGrid === x[0]), 'data-focus-key': 'wk-' + x[1],
        on: { click: function () { state.weekGrid = x[0]; UOS.router.refresh(); } }
      }, [I.get(x[2], 14), el('span', { text: x[1] })]);
    }));

    return el('div', { class: 'page' }, [
      head('week'),
      UOS.feature.scope.bar(),
      navBar('#/calendario/semana/' + U.addDays(start, -7), title, '#/calendario/semana/' + U.addDays(start, 7), '#/calendario/semana', start === U.weekStart(today), 'week'),
      how,
      state.weekGrid
        ? el('div', { class: 'card tgrid-card' }, timeGrid(start, data, today))
        : el('div', { class: 'week-layout' }, [studyCard, el('div', { class: 'card agenda-card' }, agenda)])
    ]);
  }

  UOS.views.calendar = { nav: 'calendar', title: function () { return 'Calendario'; }, render: monthView };
  UOS.views.calendarWeek = { nav: 'calendar', title: function () { return 'Semana · Calendario'; }, render: weekView };
  UOS.feature.calendar = { openEventForm, removeEvent, eventRow, eventTitle, openExport };
})();
