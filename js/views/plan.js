/* University OS — plan de estudio: reparte los temas pendientes hasta cada examen
   con tus horas libres, los repasos que tocan y los objetivos de la semana.
   El plan no se guarda: se recalcula con lo que hay cada vez que se abre. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const MAX_DAYS = 14;
  const cap1 = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  const fm = function (m) { return U.fmtMinutes(m); };

  function dayLabel(k) {
    const n = U.daysFromToday(k);
    return n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : cap1(U.fmtDate(k, { long: true }));
  }

  /* ── Mis horas ───────────────────────────────────────────── */

  function openHours() {
    const st = S.settings();
    const days = st.studyDays || [0, 0, 0, 0, 0, 0, 0];
    const values = { topicMinutes: st.topicMinutes };
    days.forEach(function (m, i) { values['d' + i] = m ? m / 60 : null; });
    const fields = [{ type: 'heading', label: 'Horas que puedes estudiar cada día' }].concat(DAYS.map(function (name, i) {
      return { name: 'd' + i, label: name, type: 'number', min: 0, max: 12, step: 0.25, inputmode: 'decimal', width: 'third', placeholder: '0' };
    })).concat([
      { type: 'heading', label: 'Cuánto te lleva un tema' },
      { name: 'topicMinutes', label: 'Tu estimación (minutos por tema)', type: 'number', min: 5, max: 1200, step: 5, inputmode: 'numeric',
        hint: 'Solo se usa en las asignaturas donde aún no hay al menos 2 temas estudiados con sesiones registradas. Cuando los haya, el plan usa lo que de verdad te han llevado.' }
    ]);
    const form = ui.form(fields, values, { onSubmit: function () { if (save()) m.close(true); } });
    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      const mins = DAYS.map(function (_, i) { return Math.round((v['d' + i] || 0) * 60); });
      S.updateSettings({ studyDays: mins.some(function (x) { return x > 0; }) ? mins : null, topicMinutes: v.topicMinutes });
      ui.toast('Horas guardadas: el plan se ha recalculado', { type: 'success' });
      return true;
    }
    const m = ui.modal({
      title: 'Tus horas de estudio', size: 'sm', body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }]
    });
  }

  /* ── Piezas ──────────────────────────────────────────────── */

  function playButton(u) {
    return ui.iconButton('playSolid', 'Estudiar este tema ahora', function () { UOS.feature.study.start(u.subjectId, u.id); }, { size: 'sm' });
  }

  function itemRow(x) {
    const u = x.unit, s = S.subject(u.subjectId), a = x.assessment;
    return el('div', { class: 'pitem' }, [
      el('button', { type: 'button', class: 'pitem__main', on: { click: function () { UOS.feature.topics.openSheet(u.id); } } }, [
        el('span', { class: 'pitem__title', text: u.title + (x.partial && !x.first ? ' (sigue)' : x.partial ? ' (empieza)' : '') }),
        el('span', { class: 'pitem__why' }, [ui.dot(U.colorHex(s.color)), el('span', { text: s.name + ' · para ' + a.title + ' ' + U.relDay(a.date).toLowerCase() })])
      ]),
      el('span', { class: 'pitem__min', text: fm(x.minutes) }),
      playButton(u)
    ]);
  }

  function dayCard(d, exams) {
    const examsHere = exams.filter(function (a) { return a.date === d.date; });
    return el('section', { class: 'card pday' + (U.daysFromToday(d.date) === 0 ? ' pday--today' : '') }, [
      el('div', { class: 'pday__head' }, [
        el('h3', { text: dayLabel(d.date) }),
        el('span', { class: 'pday__meta', text: d.cap ? fm(d.used) + ' de ' + fm(d.cap) + ' libres' + (U.daysFromToday(d.date) === 0 && d.free < d.cap ? ' (ya llevas ' + fm(d.cap - d.free) + ')' : '') : 'Sin horas este día' })
      ]),
      examsHere.length ? el('p', { class: 'pday__exam' }, [I.get('exam', 14), el('span', { text: examsHere.map(function (a) { return a.title; }).join(' · ') })]) : null,
      d.items.length ? el('div', { class: 'pday__items' }, d.items.map(itemRow)) : null
    ]);
  }

  function reviewRow(r) {
    const u = r.unit, s = S.subject(u.subjectId);
    const late = -U.daysFromToday(r.due);
    return el('div', { class: 'pitem' }, [
      el('button', { type: 'button', class: 'pitem__main', on: { click: function () { UOS.feature.topics.openSheet(u.id); } } }, [
        el('span', { class: 'pitem__title', text: u.title }),
        el('span', { class: 'pitem__why' }, [ui.dot(U.colorHex(s.color)), el('span', {
          text: s.name + ' · ' + (r.stage + 1) + '.º repaso' + (late > 0 ? ' · tocaba hace ' + U.plural(late, 'día', 'días') : '')
        })])
      ]),
      ui.button('Repasado', { size: 'sm', icon: 'check', onClick: function () { markReviewed(u.id); } })
    ]);
  }

  function markReviewed(id) {
    const u = S.reviewUnit(id);
    if (!u) return;
    const next = C.reviewInfo(u);
    ui.toast('Repaso apuntado. El siguiente, ' + U.relDay(next.due).toLowerCase() + '.', { type: 'success' });
  }

  function reviewsCard(limit) {
    const due = C.reviews();
    const week = C.reviews(U.addDays(U.todayKey(), 7)).length - due.length;
    const max = limit || 8;
    return ui.card({
      title: 'Repasos para hoy', icon: 'refresh', meta: due.length ? String(due.length) : null, flush: true,
      body: due.length
        ? el('div', { class: 'rows' }, due.slice(0, max).map(reviewRow).concat([
          due.length > max ? el('p', { class: 'rows__label', text: 'Y ' + U.plural(due.length - max, 'repaso más', 'repasos más') }) : null,
          week ? el('p', { class: 'rows__label', text: 'En los próximos 7 días: ' + U.plural(week, 'repaso más', 'repasos más') }) : null
        ]))
        : el('p', { class: 'muted small pad', text: week
          ? 'Hoy no toca ninguno. En los próximos 7 días: ' + U.plural(week, 'repaso', 'repasos') + '.'
          : 'Cuando marques un tema como estudiado, volverá aquí para repasarlo al día siguiente, a los 3, 7, 14, 30 y 60 días.' })
    });
  }

  function goalsCard() {
    const g = C.weekGoals();
    if (!g.length) return null;
    return ui.card({
      title: 'Objetivo de esta semana', icon: 'flag', flush: true,
      body: el('div', { class: 'rows' }, g.map(function (x) {
        return el('a', { class: 'goal', href: UOS.router.subjectHref(x.subject.id) }, [
          el('span', { class: 'goal__name' }, [ui.dot(U.colorHex(x.subject.color)), el('span', { text: x.subject.name })]),
          el('span', { class: 'meter goal__bar', role: 'img', 'aria-label': Math.round(x.pct * 100) + ' %' },
            el('span', { class: 'meter__fill', style: { width: Math.round(x.pct * 1000) / 10 + '%' } })),
          el('span', { class: 'goal__val' + (x.minutes >= x.goal ? ' is-done' : ''), text: fm(x.minutes) + ' de ' + fm(x.goal) })
        ]);
      }))
    });
  }

  function estimatesText(p) {
    return Object.keys(p.estimates).map(function (sid) {
      const e = p.estimates[sid], s = S.subject(sid);
      return s.name + ': ' + fm(e.minutes) + ' por tema ' + (e.source === 'measured' ? '(lo que te han llevado ' + e.n + ' temas)' : '(tu estimación)');
    }).join(' · ');
  }

  /** Para el inicio: lo que toca hoy según el plan y los repasos. null si no hay nada que enseñar. */
  function todayCard() {
    const p = C.plan();
    const due = C.reviews();
    const today = p.ready ? p.days.find(function (d) { return U.daysFromToday(d.date) === 0; }) : null;
    if (!(today && today.items.length) && !due.length) return null;
    const parts = [];
    if (today && today.items.length) {
      parts.push(el('p', { class: 'rows__label', text: 'Según tu plan · ' + fm(today.used) }));
      today.items.forEach(function (x) { parts.push(itemRow(x)); });
    }
    if (due.length) {
      parts.push(el('p', { class: 'rows__label', text: 'Repasos · ' + due.length }));
      due.slice(0, 4).forEach(function (r) { parts.push(reviewRow(r)); });
      if (due.length > 4) parts.push(el('p', { class: 'rows__label', text: 'Y ' + U.plural(due.length - 4, 'más', 'más') + ' en el plan' }));
    }
    return ui.card({ title: 'Para hoy', icon: 'target', className: 'card--today', action: ui.link('#/plan', 'Ver plan', 'card__link'), flush: true, body: el('div', { class: 'rows' }, parts) });
  }

  /* ── Pantalla ────────────────────────────────────────────── */

  function mainColumn(p) {
    if (!p.ready && p.reason === 'days') {
      return [el('div', { class: 'card' }, ui.empty({
        icon: 'clock', title: '¿Cuánto tiempo tienes para estudiar?',
        text: 'Pon las horas que puedes dedicar cada día de la semana y el plan repartirá los temas que te faltan hasta cada examen, empezando por el más cercano.',
        actions: [ui.button('Poner mis horas', { kind: 'primary', icon: 'clock', onClick: openHours })]
      }))];
    }
    if (!p.ready && p.reason === 'estimate') {
      const names = p.missing.map(function (sid) { return S.subject(sid).name; }).join(', ');
      return [el('div', { class: 'card' }, ui.empty({
        icon: 'clock', title: 'Falta saber cuánto te lleva un tema',
        text: 'En ' + names + ' todavía no hay 2 temas estudiados con tiempo registrado para medirlo. Pon tu estimación de minutos por tema; en cuanto haya datos, el plan usará los tuyos.',
        actions: [ui.button('Poner mi estimación', { kind: 'primary', onClick: openHours })]
      }))];
    }
    if (!p.tasks) {
      const exams = C.upcoming({ group: 'exam', days: 60 }).length;
      return [el('div', { class: 'card' }, ui.empty({
        icon: 'check', title: exams ? 'Nada pendiente para tus exámenes' : 'Sin exámenes en los próximos 60 días',
        text: exams ? 'Todos los temas de tus próximos exámenes están marcados como estudiados. Ahora tocan los repasos.' : 'Cuando apuntes un examen con sus temas, aquí verás cómo repartirlos.'
      }))];
    }
    const out = [];
    p.short.forEach(function (x) {
      const s = S.subject(x.assessment.subjectId);
      out.push(el('div', { class: 'note-box note-box--warning' }, [
        el('strong', { text: 'No da tiempo para ' + x.assessment.title + ' (' + s.name + ', ' + U.relDay(x.assessment.date).toLowerCase() + '). ' }),
        el('span', { text: 'Faltan ' + fm(x.minutes) + ' de ' + U.plural(x.units, 'tema', 'temas') + ' antes del examen. Sube tus horas o empieza a estudiar ya.' })
      ]));
    });
    const exams = C.upcoming({ group: 'exam', days: 60 });
    const shown = p.days.filter(function (d) {
      return d.items.length || exams.some(function (a) { return a.date === d.date; }) || U.daysFromToday(d.date) === 0;
    });
    out.push(el('p', { class: 'small muted', text: U.plural(p.tasks, 'tema por estudiar', 'temas por estudiar') + ' · ' + fm(p.total) + ' en total. ' + estimatesText(p) + '.' }));
    shown.slice(0, MAX_DAYS).forEach(function (d) { out.push(dayCard(d, exams)); });
    if (shown.length > MAX_DAYS) out.push(el('p', { class: 'small muted', text: 'Y ' + U.plural(shown.length - MAX_DAYS, 'día más', 'días más') + ' hasta el último examen.' }));
    return out;
  }

  UOS.views.plan = {
    nav: 'plan',
    title: function () { return 'Plan de estudio'; },
    render: function () {
      const p = C.plan();
      const head = ui.pageHead({
        title: 'Plan de estudio',
        subtitle: 'Los temas que te faltan, repartidos hasta cada examen con tus horas libres',
        actions: [ui.button('Mis horas', { icon: 'clock', onClick: openHours })]
      });
      const how = ui.card({ title: 'Cómo se hace', icon: 'info', body: el('div', { class: 'stack stack--tight small muted' }, [
        el('p', { text: 'Primero los temas del examen más cercano, en el orden del temario, hasta el día antes del examen.' }),
        el('p', { text: 'Lo que lleva un tema: la media de lo que te han llevado los temas ya estudiados de esa asignatura (con 2 o más), o tu estimación. Se descuenta lo que ya has registrado en ese tema.' }),
        el('p', { text: 'El plan no se guarda: se recalcula cada vez. Si un día no estudias, lo pendiente pasa a los días siguientes; si marcas un tema como estudiado, desaparece.' }),
        el('p', { text: 'Repasos: 1, 3, 7, 14, 30 y 60 días después de estudiar o repasar un tema. Son intervalos fijos: no miden lo que recuerdas.' })
      ]) });
      return el('div', { class: 'page' }, [head, el('div', { class: 'overview' }, [
        el('div', { class: 'overview__main' }, mainColumn(p)),
        el('div', { class: 'overview__side' }, [reviewsCard(), goalsCard(), how])
      ])]);
    }
  };

  UOS.feature.plan = { openHours, todayCard, reviewsCard, goalsCard, markReviewed };
})();
