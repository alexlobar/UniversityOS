/* University OS — estudio: cronómetro (barra lateral en el ordenador, barra
   inferior en el móvil), terminar y guardar la sesión, sesiones a mano y las
   piezas que usan la asignatura y la ficha del tema.
   Todo tiempo que se enseña es la suma de sesiones registradas (ARQUITECTURA.md §8). */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const LONG_MS = 12 * 3600000;            // más de 12 h seguidas: casi seguro que se quedó encendido
  let tick = null;

  /* ── Opciones de los formularios ─────────────────────────── */

  function subjectOptions(keep) {
    let list = S.subjects({ archived: false });
    if (keep && !list.some(function (s) { return s.id === keep; })) {
      const k = S.subject(keep);
      if (k) list = list.concat([k]);
    }
    return list.map(function (s) { return { id: s.id, name: s.name }; });
  }
  function unitOptions(sid) {
    return [{ id: '', name: 'Sin tema concreto' }].concat(S.units(sid).map(function (u, i) {
      return { id: u.id, name: (i + 1) + '. ' + u.title };
    }));
  }
  /** El primer tema de «Qué estudiar ahora» de esa asignatura, si lo hay. */
  function suggestedUnit(sid) {
    const x = C.studyQueue(50).find(function (q) { return q.unit.subjectId === sid; });
    return x ? x.unit.id : '';
  }
  function noSubjects() {
    ui.toast('Primero crea una asignatura', { action: { label: 'Crear', onClick: function () { UOS.feature.subjects.openForm(); } } });
  }
  function relDate(k) {
    const n = U.daysFromToday(k);
    return n === 0 ? 'Hoy' : n === -1 ? 'Ayer' : U.fmtDate(k);
  }
  /** Horas + minutos del formulario → minutos; con su validación. */
  function totalOf(v) { return Math.round((v.hours || 0) * 60 + (v.mins || 0)); }
  function durationCheck(_, all) {
    if ((all.hours != null && (all.hours < 0 || all.hours % 1)) || (all.mins != null && (all.mins < 0 || all.mins > 59 || all.mins % 1))) return 'Usa horas y minutos enteros.';
    const t = totalOf(all);
    if (t < 1) return 'La sesión tiene que durar al menos un minuto.';
    if (t > 720) return 'Como mucho 12 horas por sesión.';
    return '';
  }

  /* ── Empezar ─────────────────────────────────────────────── */

  /* ── Por bloques (pomodoro): avisos ──────────────────────────
     Un sonido corto hecho con Web Audio (sin archivos) y vibración en el móvil.
     El navegador solo deja sonar después de un toque: se prepara al empezar. */
  let audio = null;
  function unlockAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audio) audio = new AC();
      if (audio.state === 'suspended') audio.resume();
    } catch (err) { /* sin sonido */ }
  }
  function chime() {
    try { if (navigator.vibrate) navigator.vibrate([180, 90, 180]); } catch (err) { /* sin vibración */ }
    if (!audio) return;
    try {
      if (audio.state === 'suspended') audio.resume();
      const t0 = audio.currentTime + 0.02;
      [784, 1047].forEach(function (hz, i) {
        const o = audio.createOscillator(), g = audio.createGain();
        const at = t0 + i * 0.22;
        o.type = 'sine';
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
        o.connect(g);
        g.connect(audio.destination);
        o.start(at);
        o.stop(at + 0.4);
      });
    } catch (err) { /* sin sonido */ }
  }
  // Tras recargar no hay sonido hasta el primer toque: cualquier toque lo prepara.
  document.addEventListener('pointerdown', function () { const t = S.timer(); if (t && t.pomo) unlockAudio(); }, { passive: true });

  const fmtLeft = function (ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  /** En qué punto del bloque o del descanso va el cronómetro. null si no va por bloques. */
  function pomoState(t, now) {
    if (!t || !t.pomo) return null;
    now = now || Date.now();
    if (!t.pausedAt) {
      const n = t.pomo.blocks + 1;
      return { phase: 'work', n: n, left: n * t.pomo.work * 60000 - S.timerElapsed(t, now) };
    }
    if (t.breakUntil) return now < t.breakUntil ? { phase: 'break', left: t.breakUntil - now } : { phase: 'breakDone' };
    return { phase: 'paused' };
  }
  function pomoText(t) {
    const p = pomoState(t);
    if (!p) return '';
    if (p.phase === 'work') return 'Bloque ' + p.n + ' · quedan ' + fmtLeft(p.left);
    if (p.phase === 'break') return 'Descanso · ' + fmtLeft(p.left);
    if (p.phase === 'breakDone') return 'Descanso terminado';
    return 'En pausa';
  }

  let notifiedBreak = null;               // el descanso del que ya se avisó (uno por cada fin)
  function pomoCheck() {
    const t = S.timer();
    if (!t || !t.pomo) return;
    const now = Date.now();
    if (!t.pausedAt) {
      const r = S.endTimerBlock(now);
      if (!r) return;
      const until = S.timer().breakUntil;
      const late = now - r.at > 60000;
      const over = until <= now;
      if (over) notifiedBreak = until;
      chime();
      ui.toast((late ? 'El bloque ' + r.n + ' terminó a las ' + U.timeOf(r.at) + ': el cronómetro ha contado hasta ahí. ' : 'Bloque ' + r.n + ' terminado. ') +
        (over ? 'El descanso ya ha pasado: sigue cuando quieras.' : 'Descansa ' + r.rest + ' min' + (r.long ? ' (descanso largo)' : '') + '.'), {
        duration: 15000, action: { label: over ? 'Seguir' : 'Saltar descanso', onClick: function () { S.resumeTimer(); } }
      });
      return;
    }
    if (t.breakUntil && now >= t.breakUntil && notifiedBreak !== t.breakUntil) {
      notifiedBreak = t.breakUntil;
      chime();
      ui.toast('Descanso terminado. ¿Seguimos?', { duration: 15000, action: { label: 'Seguir', onClick: function () { unlockAudio(); S.resumeTimer(); } } });
    }
  }

  function start(sid, unitId) {
    unlockAudio();
    const cur = S.timer();
    if (cur) {
      const s = S.subject(cur.subjectId);
      ui.toast('Ya estás estudiando ' + (s ? s.name : 'otra asignatura') + '. Termina esa sesión antes de empezar otra.', {
        action: { label: 'Terminar', onClick: openStop }
      });
      return false;
    }
    const t = S.startTimer(sid, unitId || null);
    if (!t) return false;
    const s = S.subject(sid), u = unitId ? S.unit(unitId) : null;
    ui.toast('Cronómetro en marcha · ' + s.name + (u ? ' · ' + u.title : '') +
      (t.pomo ? ' · bloques de ' + t.pomo.work + ' min y ' + t.pomo.rest + ' de descanso' : ''), { type: 'success' });
    return true;
  }

  /** Pregunta asignatura y tema (con una propuesta) y empieza. */
  function openStart(d) {
    d = d || {};
    if (S.timer()) { start(); return; }
    const opts = subjectOptions(d.subjectId);
    if (!opts.length) { noSubjects(); return; }
    const q = C.studyQueue(1)[0];
    const sid0 = d.subjectId || (q ? q.unit.subjectId : opts[0].id);
    const p = S.settings().pomodoro;
    const form = ui.form([
      { name: 'subjectId', label: 'Asignatura', type: 'select', options: opts },
      { name: 'unitId', label: 'Tema', type: 'select', options: unitOptions(sid0),
        hint: 'Opcional. Se propone el primero de «Qué estudiar ahora». Así sabrás cuánto tiempo dedicas a cada tema.' },
      { name: 'pomo', type: 'toggle', toggleLabel: 'Por bloques: ' + p.work + ' min y ' + p.rest + ' de descanso',
        hint: 'Pomodoro. Avisa al terminar cada bloque y se para mientras descansas. Las duraciones, en Ajustes → Cronómetro.' }
    ], { subjectId: sid0, unitId: d.unitId || suggestedUnit(sid0), pomo: p.on }, {
      onSubmit: go,
      onChange: function (name, v, api) {
        if (name === 'subjectId') api.setOptions('unitId', unitOptions(v.subjectId), suggestedUnit(v.subjectId));
      }
    });
    function go() {
      const v = form.get();
      // Lo elegido aquí queda como preferencia para la próxima vez.
      if (v.pomo !== S.settings().pomodoro.on) S.updateSettings({ pomodoro: Object.assign({}, S.settings().pomodoro, { on: v.pomo }) });
      if (start(v.subjectId, v.unitId || null)) m.close(true);
    }
    const m = ui.modal({
      title: 'Empezar a estudiar', size: 'sm', body: form.node,
      actions: [
        { label: 'Cancelar', kind: 'ghost' },
        { label: 'Empezar', kind: 'primary', icon: 'playSolid', primary: true, onClick: function () { go(); return false; } }
      ]
    });
  }

  /** Cambiar la asignatura o el tema del cronómetro en marcha (se empezó con el equivocado). */
  function openChange() {
    const t = S.timer();
    if (!t) return;
    const form = ui.form([
      { name: 'subjectId', label: 'Asignatura', type: 'select', options: subjectOptions(t.subjectId) },
      { name: 'unitId', label: 'Tema', type: 'select', options: unitOptions(t.subjectId) }
    ], { subjectId: t.subjectId, unitId: t.unitId || '' }, {
      onSubmit: function () { save(); m.close(true); },
      onChange: function (name, v, api) { if (name === 'subjectId') api.setOptions('unitId', unitOptions(v.subjectId), ''); }
    });
    function save() { const v = form.get(); S.setTimerTarget(v.subjectId, v.unitId || null); }
    const m = ui.modal({
      title: 'Qué estás estudiando', size: 'sm', body: form.node,
      actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Cambiar', kind: 'primary', primary: true, onClick: save }]
    });
  }

  /* ── Terminar ────────────────────────────────────────────── */

  /** Pausa el cronómetro y pregunta cómo guardar la sesión. Cerrar sin elegir lo deja en pausa. */
  function openStop() {
    if (!S.timer()) return;
    S.pauseTimer();
    const t = S.timer();
    const ms = S.timerElapsed(t);
    const long = ms > LONG_MS;
    const minutes = Math.min(720, Math.max(1, Math.round(ms / 60000)));
    const startKey = U.toKey(new Date(t.startedAt));
    const unit0 = t.unitId ? S.unit(t.unitId) : null;

    const form = ui.form([
      { name: 'subjectId', label: 'Asignatura', type: 'select', options: subjectOptions(t.subjectId), width: 'half' },
      { name: 'unitId', label: 'Tema', type: 'select', options: unitOptions(t.subjectId), width: 'half' },
      { name: 'hours', label: 'Horas', type: 'number', min: 0, max: 12, step: 1, width: 'half', inputmode: 'numeric' },
      { name: 'mins', label: 'Minutos', type: 'number', min: 0, max: 59, step: 1, width: 'half', inputmode: 'numeric', validate: durationCheck },
      { name: 'status', label: '¿Cómo queda el tema?', type: 'segmented', options: U.UNIT_STATUS },
      { name: 'note', label: 'Nota', type: 'textarea', rows: 2, maxlength: 500, placeholder: 'Opcional: qué has hecho (ejercicios, resumen, repaso…)' }
    ], {
      subjectId: t.subjectId, unitId: t.unitId || '',
      hours: Math.floor(minutes / 60), mins: minutes % 60,
      status: unit0 ? unit0.status : 'pending', note: ''
    }, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v, api) {
        if (name === 'subjectId') api.setOptions('unitId', unitOptions(v.subjectId), '');
        if (name === 'subjectId' || name === 'unitId') syncStatus(api);
      }
    });
    function syncStatus(api) {
      const u = S.unit(api.read('unitId'));
      api.show('status', !!u);
      if (u) { const r = api.field('status').querySelector('input[value="' + u.status + '"]'); if (r) r.checked = true; }
    }
    syncStatus(form);

    function save() {
      if (!form.validate()) return false;
      const cur = S.timer();
      if (!cur) return true;
      const v = form.get();
      const rec = S.saveSession({
        subjectId: v.subjectId, unitId: v.unitId || null, date: startKey, time: U.timeOf(cur.startedAt),
        minutes: totalOf(v), source: 'timer', note: v.note
      });
      if (!rec) return false;
      const u = rec.unitId ? S.unit(rec.unitId) : null;
      if (u && v.status && v.status !== u.status) S.setUnitStatus(u.id, v.status);
      S.clearTimer();
      ui.toast('Sesión guardada · ' + U.fmtMinutes(rec.minutes) + (u ? ' de «' + u.title + '»' : ''), { type: 'success' });
      return true;
    }

    const today = U.todayKey();
    const m = ui.modal({
      title: 'Terminar sesión', size: 'md',
      body: el('div', { class: 'stack' }, [
        el('div', { class: 'stop-sum' }, [
          el('span', { class: 'stop-sum__clock', text: U.fmtClock(ms) }),
          el('span', { class: 'muted', text: 'Empezaste ' + (startKey === today ? 'hoy' : relDate(startKey).toLowerCase()) + ' a las ' + U.timeOf(t.startedAt) +
            (t.pausedMs >= 60000 ? '. No cuentan ' + U.fmtMinutes(t.pausedMs / 60000) + ' de pausas.' : '.') })
        ]),
        long ? el('p', { class: 'note-box note-box--warning', text: 'El cronómetro lleva más de 12 horas: ¿se quedó encendido? Corrige la duración antes de guardar.' }) : null,
        ms < 60000 ? el('p', { class: 'note-box', text: 'Ha contado menos de un minuto: se guardará como 1 minuto si no lo cambias.' }) : null,
        form.node
      ]),
      actions: [
        { label: 'Descartar', kind: 'danger-ghost', icon: 'trash', onClick: async function () {
          const ok = await ui.confirm({ title: 'Descartar la sesión', message: 'El tiempo contado (' + U.fmtClock(ms) + ') no se guardará.', confirmLabel: 'Descartar', danger: true });
          if (ok) { S.clearTimer(); m.close(true); ui.toast('Sesión descartada'); }
          return false;
        } },
        { spacer: true },
        { label: 'Seguir estudiando', kind: 'ghost', icon: 'playSolid', onClick: function () { S.resumeTimer(); } },
        { label: 'Guardar sesión', kind: 'primary', primary: true, onClick: save }
      ]
    });
  }

  /* ── Sesiones a mano ─────────────────────────────────────── */

  function openForm(id, d) {
    const x = id ? S.session(id) : null;
    d = d || {};
    const opts = subjectOptions(x ? x.subjectId : d.subjectId);
    if (!opts.length) { noSubjects(); return; }
    const sid0 = x ? x.subjectId : (d.subjectId || opts[0].id);
    const min0 = x ? x.minutes : 60;
    const form = ui.form([
      { name: 'subjectId', label: 'Asignatura', type: 'select', options: opts, width: 'half' },
      { name: 'unitId', label: 'Tema', type: 'select', options: unitOptions(sid0), width: 'half' },
      { name: 'date', label: 'Día', type: 'date', required: true, width: 'half',
        validate: function (v) { return v && v > U.todayKey() ? 'Solo se registra lo ya estudiado: elige hoy o un día anterior.' : ''; } },
      { name: 'time', label: 'Hora de inicio', type: 'time', width: 'half', hint: 'Opcional.' },
      { name: 'hours', label: 'Horas', type: 'number', min: 0, max: 12, step: 1, width: 'half', inputmode: 'numeric' },
      { name: 'mins', label: 'Minutos', type: 'number', min: 0, max: 59, step: 1, width: 'half', inputmode: 'numeric', validate: durationCheck },
      { name: 'note', label: 'Nota', type: 'textarea', rows: 2, maxlength: 500, placeholder: 'Opcional: qué has hecho' }
    ], {
      subjectId: sid0, unitId: x ? (x.unitId || '') : (d.unitId || ''),
      date: x ? x.date : (d.date && d.date <= U.todayKey() ? d.date : U.todayKey()), time: x ? x.time : '',
      hours: Math.floor(min0 / 60), mins: min0 % 60, note: x ? x.note : ''
    }, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v, api) { if (name === 'subjectId') api.setOptions('unitId', unitOptions(v.subjectId), ''); }
    });

    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      const rec = S.saveSession({
        id: x ? x.id : null, subjectId: v.subjectId, unitId: v.unitId || null,
        date: v.date, time: v.time, minutes: totalOf(v), note: v.note
      });
      if (rec) ui.toast(x ? 'Sesión actualizada' : 'Sesión registrada · ' + U.fmtMinutes(rec.minutes), { type: 'success' });
      return !!rec;
    }

    const m = ui.modal({
      title: x ? 'Editar sesión' : 'Registrar sesión',
      subtitle: x ? (x.source === 'timer' ? 'Medida con el cronómetro' : 'Registrada a mano') : 'Lo que ya has estudiado sin cronómetro',
      body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [
        x ? { label: 'Eliminar', kind: 'danger-ghost', icon: 'trash', onClick: function () { removeSession(x.id); } } : null,
        { spacer: true },
        { label: 'Cancelar', kind: 'ghost' },
        { label: x ? 'Guardar' : 'Registrar', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  function removeSession(id) {
    const rec = S.deleteSession(id);
    if (rec) ui.toast('Sesión eliminada', { action: { label: 'Deshacer', onClick: function () { S.restore('sessions', rec); } } });
  }

  /** Todas las sesiones de una asignatura (la tarjeta del resumen solo enseña las últimas). */
  function openList(sid) {
    const s0 = S.subject(sid);
    if (!s0) return;
    ui.modal({
      title: 'Sesiones de estudio', subtitle: s0.name, size: 'md', live: true,
      body: function (api) {
        if (!S.subject(sid)) { setTimeout(function () { api.close(true); }, 0); return el('p'); }
        const list = S.sessions(sid);
        if (!list.length) return ui.empty({ compact: true, icon: 'stopwatch', title: 'No quedan sesiones' });
        const tot = C.studyTotals({ subjectId: sid });
        return el('div', { class: 'stack' }, [
          el('p', { class: 'muted', text: U.fmtMinutes(tot.minutes) + ' en ' + U.plural(tot.count, 'sesión', 'sesiones') }),
          el('div', { class: 'rows rows--tight' }, list.map(function (x) { return row(x); }))
        ]);
      },
      actions: [{ label: 'Registrar sesión', icon: 'plus', onClick: function () { openForm(null, { subjectId: sid }); return false; } }, { spacer: true }, { label: 'Cerrar', kind: 'ghost' }]
    });
  }

  /* ── Piezas ──────────────────────────────────────────────── */

  /** Fila de sesión. o: { showSubject, hideDate, inUnit (dentro de la ficha del tema: el título es el día) } */
  function row(x, o) {
    o = o || {};
    const s = S.subject(x.subjectId);
    const u = x.unitId ? S.unit(x.unitId) : null;
    const when = relDate(x.date) + (x.time ? ' · ' + x.time : '');
    const title = o.inUnit ? when : u ? u.title : o.showSubject && s ? s.name : 'Sin tema concreto';
    return el('button', { type: 'button', class: 'srow', 'data-focus-key': 'ses-' + x.id, title: 'Editar sesión', on: { click: function () { openForm(x.id); } } }, [
      el('span', { class: 'srow__icon', title: x.source === 'timer' ? 'Con el cronómetro' : 'Registrada a mano' }, I.get(x.source === 'timer' ? 'stopwatch' : 'pen', 14)),
      el('span', { class: 'srow__main' }, [
        el('span', { class: 'srow__title', text: title }),
        el('span', { class: 'srow__meta' }, [
          o.showSubject && s && u ? ui.subjectChip(s) : null,
          o.inUnit || o.hideDate ? null : el('span', { text: when }),
          x.note ? el('span', { class: 'srow__note', text: x.note }) : null
        ])
      ]),
      el('span', { class: 'srow__dur', text: U.fmtMinutes(x.minutes) })
    ]);
  }

  function mini(value, label) {
    return el('div', { class: 'mini-stat' }, [el('strong', { text: value }), el('span', { text: label })]);
  }

  /** Tarjeta «Tiempo de estudio» del resumen de la asignatura. */
  function subjectCard(s) {
    const all = S.sessions(s.id);
    const action = [
      ui.button('Estudiar', { icon: 'stopwatch', size: 'sm', kind: 'ghost', onClick: function () { openStart({ subjectId: s.id }); } }),
      ui.iconButton('plus', 'Registrar sesión a mano', function () { openForm(null, { subjectId: s.id }); }, { size: 'sm' })
    ];
    const goalText = s.weeklyGoal ? 'Objetivo: ' + U.fmtMinutes(s.weeklyGoal) + ' a la semana. ' : '';
    if (!all.length) {
      return ui.card({
        title: 'Tiempo de estudio', icon: 'clock', action: action,
        body: el('p', { class: 'muted', text: goalText + 'Sin sesiones todavía. Usa el cronómetro al estudiar, o registra a mano lo que ya hayas hecho: aquí verás el tiempo dedicado.' })
      });
    }
    const wk = U.weekStart(U.todayKey());
    const week = C.studyTotals({ subjectId: s.id, from: wk, to: U.addDays(wk, 6) });
    const total = C.studyTotals({ subjectId: s.id });
    const pct = s.weeklyGoal ? Math.min(1, week.minutes / s.weeklyGoal) : 0;
    return ui.card({
      title: 'Tiempo de estudio', icon: 'clock', action: action,
      body: el('div', null, [
        s.weeklyGoal ? el('div', { class: 'goal goal--inline' }, [
          el('span', { class: 'goal__name', text: 'Objetivo semanal' }),
          el('span', { class: 'meter goal__bar' }, el('span', { class: 'meter__fill', style: { width: Math.round(pct * 1000) / 10 + '%' } })),
          el('span', { class: 'goal__val' + (week.minutes >= s.weeklyGoal ? ' is-done' : ''), text: U.fmtMinutes(week.minutes) + ' de ' + U.fmtMinutes(s.weeklyGoal) })
        ]) : null,
        el('div', { class: 'mini-stats' }, [
          mini(U.fmtMinutes(week.minutes), 'esta semana'),
          mini(U.fmtMinutes(total.minutes), 'en total'),
          mini(String(total.count), total.count === 1 ? 'sesión' : 'sesiones')
        ]),
        el('div', { class: 'rows rows--tight' }, all.slice(0, 4).map(function (x) { return row(x); })),
        all.length > 4 ? ui.button('Ver las ' + all.length + ' sesiones', { size: 'sm', kind: 'ghost', onClick: function () { openList(s.id); } }) : null
      ])
    });
  }

  /** Bloque de la ficha del tema: tiempo dedicado y botón para estudiarlo. */
  function unitBlock(u) {
    const list = S.sessions(u.subjectId).filter(function (x) { return x.unitId === u.id; });
    const t = S.timer();
    const action = t && t.unitId === u.id
      ? ui.badge(t.pausedAt ? 'En pausa' : 'Estudiando ahora', 'accent')
      : ui.button('Estudiar este tema', { icon: 'stopwatch', size: 'sm', kind: 'ghost', onClick: function () { start(u.subjectId, u.id); } });
    const total = list.reduce(function (n, x) { return n + x.minutes; }, 0);
    return {
      count: list.length,
      action: action,
      content: list.length ? el('div', { class: 'stack stack--tight' }, [
        el('p', { class: 'muted small', text: U.fmtMinutes(total) + ' en ' + U.plural(list.length, 'sesión', 'sesiones') }),
        el('div', { class: 'rows rows--tight' }, list.slice(0, 3).map(function (x) { return row(x, { inUnit: true }); }))
      ]) : el('p', { class: 'muted small', text: 'Sin sesiones de este tema.' })
    };
  }

  /* ── Semana de estudio (inicio y vista Semana del calendario) ──
     Una sola serie (minutos por día) en el color de acento: los colores de
     asignatura los elige el usuario y no se distinguen bien entre sí, así que el
     reparto por asignatura va con nombres (tooltip y lista), nunca solo con color. */

  /** Paso de las marcas del eje: como mucho 4 marcas por encima de cero. */
  function tickStep(max) {
    const steps = [15, 30, 60, 120, 180, 240, 360, 480, 720];
    for (let i = 0; i < steps.length; i++) if (Math.ceil(max / steps[i]) <= 4) return steps[i];
    return 720;
  }
  /** Un solo estilo por eje: en minutos si no llega a una hora, si no en horas. */
  function tickLabel(m, top) { return m === 0 ? '0' : top < 60 ? m + ' min' : U.fmtNum(m / 60, 1) + ' h'; }

  function weekChart(w) {
    const today = U.todayKey();
    const max = Math.max.apply(null, w.days.map(function (d) { return d.minutes; }));
    const step = tickStep(max);
    const top = Math.max(step, Math.ceil(max / step) * step);
    const ticks = [];
    for (let t = 0; t <= top; t += step) ticks.push(t);
    const pctOf = function (m) { return (m / top * 100) + '%'; };

    const tip = el('div', { class: 'wchart__tip', role: 'tooltip', hidden: true });
    const plot = el('div', { class: 'wchart__plot' }, [
      el('div', { class: 'wchart__grid', 'aria-hidden': 'true' }, ticks.map(function (t) {
        return el('span', { class: 'wchart__line' + (t === 0 ? ' is-base' : ''), style: { bottom: pctOf(t) } });
      })),
      el('div', { class: 'wchart__cols' }, w.days.map(function (d) {
        const dayName = U.WEEKDAYS[U.fromKey(d.date).getDay()] + ' ' + U.fmtDate(d.date);
        const col = el('button', {
          type: 'button', class: 'wchart__col' + (d.date === today ? ' is-today' : ''),
          'aria-label': dayName + ': ' + (d.minutes ? U.fmtMinutes(d.minutes) : 'sin sesiones'),
          on: {
            pointerenter: function () { showTip(col, d, dayName); },
            pointerleave: hideTip, focus: function () { showTip(col, d, dayName); }, blur: hideTip
          }
        }, d.minutes ? el('span', { class: 'wchart__bar', style: { height: pctOf(d.minutes) } }) : null);
        return col;
      })),
      tip
    ]);

    function showTip(col, d, dayName) {
      const parts = Object.keys(d.parts).map(function (sid) { return { s: S.subject(sid), m: d.parts[sid] }; })
        .sort(function (a, b) { return b.m - a.m; });
      ui.swap(tip, el('div', null, [
        el('div', { class: 'wchart__tip-head' }, [
          el('strong', { text: d.minutes ? U.fmtMinutes(d.minutes) : 'Sin sesiones' }),
          el('span', { text: dayName })
        ]),
        parts.length > 1 || (parts[0] && parts[0].s) ? el('div', { class: 'wchart__tip-rows' }, parts.map(function (p) {
          return el('div', { class: 'wchart__tip-row' }, [
            el('span', { class: 'wchart__key', style: { '--c': U.colorHex(p.s ? p.s.color : 'slate') } }),
            el('strong', { text: U.fmtMinutes(p.m) }),
            el('span', { text: p.s ? p.s.name : '' })
          ]);
        })) : null
      ]));
      tip.hidden = false;
      const pr = plot.getBoundingClientRect(), cr = col.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      const x = Math.min(Math.max(cr.left - pr.left + cr.width / 2, half), pr.width - half);
      const barTop = pr.height * (1 - d.minutes / top);
      tip.style.setProperty('left', x + 'px');
      tip.style.setProperty('top', Math.max(0, barTop - tip.offsetHeight - 8) + 'px');
    }
    function hideTip() { tip.hidden = true; }

    const chart = el('div', { class: 'wchart' }, [
      el('div', { class: 'wchart__y', 'aria-hidden': 'true' }, ticks.map(function (t) {
        return el('span', { class: 'wchart__tick', style: { bottom: pctOf(t) }, text: tickLabel(t, top) });
      })),
      plot,
      el('span'),
      el('div', { class: 'wchart__x', 'aria-hidden': 'true' }, w.days.map(function (d) {
        const dt = U.fromKey(d.date);
        return el('span', { class: 'wchart__day' + (d.date === today ? ' is-today' : d.date > today ? ' is-future' : '') }, [
          el('span', { text: U.WEEK_LETTERS[(dt.getDay() + 6) % 7] }),
          el('span', { class: 'wchart__date', text: String(dt.getDate()) })
        ]);
      }))
    ]);

    // Vista en tabla: los mismos datos sin depender del gráfico ni del ratón.
    const table = el('table', { class: 'wtable', hidden: true }, [
      el('thead', null, el('tr', null, [el('th', { text: 'Día' }), el('th', { text: 'Tiempo' })])),
      el('tbody', null, w.days.map(function (d) {
        return el('tr', null, [
          el('td', { text: U.WEEKDAYS[U.fromKey(d.date).getDay()] + ' ' + U.fmtDate(d.date) }),
          el('td', { text: d.minutes ? U.fmtMinutes(d.minutes) : '—' })
        ]);
      })),
      el('tfoot', null, el('tr', null, [el('td', { text: 'Total' }), el('td', { text: U.fmtMinutes(w.total) })]))
    ]);
    const toggle = el('button', { type: 'button', class: 'wchart__toggle', on: { click: function () {
      const showTable = table.hidden;
      table.hidden = !showTable;
      chart.hidden = showTable;
      toggle.textContent = showTable ? 'Ver gráfico' : 'Ver como tabla';
    } } }, 'Ver como tabla');

    return el('figure', { class: 'wfig', 'aria-label': 'Tiempo de estudio por día, del ' + U.fmtDate(w.start) + ' al ' + U.fmtDate(w.end) }, [chart, table, toggle]);
  }

  /** Reparto de la semana por asignatura: nombre, parte del total y tiempo. */
  function weekSubjects(w, limit) {
    const list = limit ? w.subjects.slice(0, limit) : w.subjects;
    const rest = w.subjects.slice(list.length).reduce(function (n, x) { return n + x.minutes; }, 0);
    const rows = list.map(function (x) {
      const s = S.subject(x.subjectId);
      const hex = U.colorHex(s ? s.color : 'slate');
      return el(s ? 'a' : 'div', { class: 'wsub', href: s ? UOS.router.subjectHref(s.id) : null }, [
        el('span', { class: 'wsub__name' }, [ui.dot(hex), el('span', { text: s ? s.name : 'Asignatura eliminada' })]),
        el('span', { class: 'wsub__track', title: U.pct(x.minutes / w.total) + ' de la semana' }, el('span', { class: 'wsub__fill', style: { width: (x.minutes / w.total * 100) + '%', '--c': hex } })),
        el('span', { class: 'wsub__val', text: U.fmtMinutes(x.minutes) })
      ]);
    });
    if (rest) rows.push(el('div', { class: 'wsub wsub--rest' }, [
      el('span', { class: 'wsub__name muted', text: 'Otras ' + (w.subjects.length - list.length) }),
      el('span'), el('span', { class: 'wsub__val', text: U.fmtMinutes(rest) })
    ]));
    return el('div', { class: 'wsubs' }, rows);
  }

  /** Total de la semana y, si ya llevabas tiempo usando el registro, la anterior (solo el número). */
  function weekSummary(w) {
    const prevStart = U.addDays(w.start, -7);
    const older = S.sessions().some(function (x) { return x.date < w.start; });
    const prev = older ? C.studyTotals({ from: prevStart, to: U.addDays(prevStart, 6) }) : null;
    return el('div', { class: 'wsum' }, [
      el('strong', { class: 'wsum__value', text: U.fmtMinutes(w.total) }),
      el('span', { class: 'wsum__sub', text: (w.count ? U.plural(w.count, 'sesión', 'sesiones') : 'Sin sesiones') +
        (prev ? ' · semana anterior: ' + U.fmtMinutes(prev.minutes) : '') })
    ]);
  }

  /* ── Cronómetro en pantalla ──────────────────────────────── */

  function timerCard(t, bar) {
    const s = S.subject(t.subjectId);
    const u = t.unitId ? S.unit(t.unitId) : null;
    const hex = U.colorHex(s ? s.color : 'indigo');
    const paused = !!t.pausedAt;
    const onBreak = paused && !!t.breakUntil;
    // Por bloques, la segunda línea dice cuánto queda del bloque o del descanso (el tema sale al pasar el ratón).
    const unitLine = t.pomo
      ? el('span', { class: 'timer__unit timer__pomo', 'data-pomo': '', title: u ? u.title : 'Sin tema concreto', text: pomoText(t) })
      : el('span', { class: 'timer__unit', text: paused ? 'En pausa' + (u ? ' · ' + u.title : '') : (u ? u.title : 'Sin tema concreto') });
    return el('div', { class: 'timer' + (paused ? ' is-paused' : '') + (onBreak ? ' is-break' : '') + (bar ? ' timer--bar' : ''), style: { '--c': hex } }, [
      el('button', { type: 'button', class: 'timer__info', 'data-focus-key': 'timer-info', title: 'Cambiar asignatura o tema', on: { click: openChange } }, [
        el('span', { class: 'timer__subject' }, [ui.dot(hex), el('span', { text: s ? s.name : '' })]),
        unitLine
      ]),
      el('span', { class: 'timer__clock', 'data-clock': '', text: U.fmtClock(S.timerElapsed(t)) }),
      el('span', { class: 'timer__focus' }, ui.iconButton('expand', 'Modo concentración', openFocus, { size: 'sm', kind: 'ghost', focusKey: 'timer-focus' })),
      el('span', { class: 'timer__btns' }, [
        ui.iconButton(paused ? 'playSolid' : 'pause', onBreak ? 'Seguir (termina el descanso)' : paused ? 'Seguir' : 'Pausar',
          function () { unlockAudio(); if (paused) S.resumeTimer(); else S.pauseTimer(); },
          { size: 'sm', kind: 'secondary', focusKey: 'timer-toggle' }),
        ui.button(bar ? '' : 'Terminar', { icon: 'check', size: 'sm', kind: 'primary', title: 'Terminar y guardar la sesión', focusKey: 'timer-stop', onClick: openStop })
      ])
    ]);
  }

  /* ── Modo concentración ──────────────────────────────────────
     El cronómetro a pantalla completa: asignatura, tema, reloj grande y, por bloques,
     cuánto queda. Mientras está abierto pide que la pantalla no se apague (si el
     navegador lo permite), para que el aviso del bloque llegue a su hora. */
  let focusNode = null, wakeLock = null;
  const canFull = !!(document.documentElement.requestFullscreen && document.exitFullscreen);

  function lockScreen() {
    if (!focusNode || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (l) {
      wakeLock = l;
      l.addEventListener('release', function () { wakeLock = null; });
      if (!focusNode) l.release();
    }).catch(function () { wakeLock = null; });
  }
  function unlockScreen() {
    if (wakeLock) { const l = wakeLock; wakeLock = null; l.release().catch(function () { /* ya suelto */ }); }
  }

  function toggleFull() {
    if (!canFull) return;
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(function () { /* el navegador no deja */ });
  }

  /** Qué parte del bloque (o del descanso) ha pasado, de 0 a 1. */
  function pomoFill(t) {
    const p = pomoState(t);
    if (!p) return 0;
    if (p.phase === 'work') return Math.min(1, Math.max(0, 1 - p.left / (t.pomo.work * 60000)));
    if (p.phase === 'break') return Math.min(1, Math.max(0, 1 - p.left / Math.max(1, t.breakUntil - t.pausedAt)));
    return p.phase === 'breakDone' ? 1 : 0;
  }

  function focusBody(t) {
    const s = S.subject(t.subjectId);
    const u = t.unitId ? S.unit(t.unitId) : null;
    const hex = U.colorHex(s ? s.color : 'indigo');
    const paused = !!t.pausedAt;
    const onBreak = paused && !!t.breakUntil;
    return el('div', { class: 'focus__inner' + (paused ? ' is-paused' : '') + (onBreak ? ' is-break' : ''), style: { '--c': hex } }, [
      el('div', { class: 'focus__top' }, [
        canFull ? ui.iconButton('expand', document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa', toggleFull, { kind: 'ghost', focusKey: 'focus-full' }) : null,
        ui.iconButton('x', 'Salir del modo concentración (Esc)', closeFocus, { kind: 'ghost', focusKey: 'focus-close' })
      ]),
      el('div', { class: 'focus__main' }, [
        el('p', { class: 'focus__subject' }, [ui.dot(hex), el('span', { text: s ? s.name : '' })]),
        el('p', { class: 'focus__unit', text: u ? u.title : 'Sin tema concreto' }),
        el('p', { class: 'focus__clock', 'data-clock': '', text: U.fmtClock(S.timerElapsed(t)) }),
        t.pomo
          ? el('p', { class: 'focus__state', 'data-pomo': '', text: pomoText(t) })
          : el('p', { class: 'focus__state', text: paused ? 'En pausa' : 'Estudiando' }),
        t.pomo ? el('div', { class: 'focus__bar', role: 'presentation' }, el('div', { class: 'focus__fill', 'data-pomo-fill': '', style: { width: Math.round(pomoFill(t) * 100) + '%' } })) : null,
        el('div', { class: 'focus__btns' }, [
          ui.button(paused ? 'Seguir' : 'Pausar', { icon: paused ? 'playSolid' : 'pause', kind: 'secondary', focusKey: 'focus-toggle',
            onClick: function () { unlockAudio(); if (paused) S.resumeTimer(); else S.pauseTimer(); } }),
          ui.button('Terminar', { icon: 'check', kind: 'primary', focusKey: 'focus-stop', onClick: openStop })
        ]),
        t.pomo ? el('p', { class: 'focus__note', text: 'Bloques de ' + t.pomo.work + ' min · ' + U.plural(t.pomo.blocks, 'bloque hecho', 'bloques hechos') }) : null
      ])
    ]);
  }

  function openFocus() {
    const t = S.timer();
    if (!t) { openStart(); return; }
    unlockAudio();
    if (!focusNode) {
      focusNode = el('div', { class: 'focus', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Modo concentración' });
      document.body.appendChild(focusNode);
      document.body.classList.add('has-focus');
    }
    ui.swap(focusNode, focusBody(t));
    const btn = focusNode.querySelector('[data-focus-key="focus-toggle"]');
    if (btn) btn.focus({ preventScroll: true });
    lockScreen();
  }

  function closeFocus() {
    if (!focusNode) return;
    focusNode.remove();
    focusNode = null;
    document.body.classList.remove('has-focus');
    unlockScreen();
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () { /* */ });
  }

  function paintFocus(t) {
    if (!focusNode) return;
    if (!t) { closeFocus(); return; }
    ui.swap(focusNode, focusBody(t));
  }

  // Esc sale (si no hay una ventana encima). Se registra antes que los modales: así
  // un Esc que cierra «Terminar» no cierra también el modo concentración.
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && focusNode && !ui.topModal()) { ev.preventDefault(); closeFocus(); }
  }, true);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') lockScreen(); });
  document.addEventListener('fullscreenchange', function () { paintFocus(S.timer()); });

  function paintTimer() {
    const t = S.timer();
    const side = document.getElementById('sideTimer');
    if (side) {
      ui.swap(side, t ? timerCard(t, false) : el('button', {
        type: 'button', class: 'nav__item nav__item--study', 'data-focus-key': 'timer-start', on: { click: function () { openStart(); } }
      }, [I.get('stopwatch', 18), el('span', { text: 'Empezar a estudiar' })]));
    }
    const bar = document.getElementById('timerBar');
    if (bar) {
      bar.hidden = !t;
      if (t) ui.swap(bar, timerCard(t, true)); else U.clear(bar);
    }
    document.body.classList.toggle('has-timer', !!t);
    paintFocus(t);
    syncTick();
  }

  /** El reloj avanza cada segundo mientras cuenta (y durante un descanso, hasta avisar
      de que ha terminado); el tiempo sale siempre de las marcas guardadas. */
  function needsTick(t) {
    return !!t && (!t.pausedAt || (!!t.breakUntil && notifiedBreak !== t.breakUntil));
  }
  function syncTick() {
    const need = needsTick(S.timer());
    if (need && !tick) tick = setInterval(updateClocks, 1000);
    if (!need && tick) { clearInterval(tick); tick = null; }
    updateClocks();
  }

  const TITLE_RE = /^[⏱⏸☕] [\d:]+ · /;
  function updateClocks() {
    pomoCheck();
    const t = S.timer();
    if (tick && !needsTick(t)) { clearInterval(tick); tick = null; }
    const txt = t ? U.fmtClock(S.timerElapsed(t)) : '';
    document.querySelectorAll('[data-clock]').forEach(function (n) { if (n.textContent !== txt) n.textContent = txt; });
    const ptxt = t && t.pomo ? pomoText(t) : '';
    document.querySelectorAll('[data-pomo]').forEach(function (n) { if (n.textContent !== ptxt) n.textContent = ptxt; });
    if (focusNode && t && t.pomo) {
      const w = Math.round(pomoFill(t) * 100) + '%';
      focusNode.querySelectorAll('[data-pomo-fill]').forEach(function (n) { n.style.setProperty('width', w); });
    }
    // En la pestaña del navegador se ve el tiempo aunque estés en otra (en el descanso, lo que le queda).
    const p = pomoState(t);
    const base = document.title.replace(TITLE_RE, '');
    const next = !t ? base : p && p.phase === 'break' ? '☕ ' + fmtLeft(p.left) + ' · ' + base : (t.pausedAt ? '⏸ ' : '⏱ ') + txt + ' · ' + base;
    if (document.title !== next) document.title = next;
  }

  UOS.router.onRender(updateClocks);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') updateClocks(); });

  UOS.feature.study = {
    start, openStart, openStop, openChange, openFocus, openForm, openList, removeSession,
    row, subjectCard, unitBlock, paintTimer,
    weekChart, weekSubjects, weekSummary
  };
})();
