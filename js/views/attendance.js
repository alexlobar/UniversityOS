/* University OS — asistencia a clase: el límite de faltas de la guía docente
   (un número, o un % mínimo sobre las clases) y las faltas que apuntas, desde la
   asignatura o desde la clase del calendario. Solo cuenta lo que apuntas. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const faltas = function (n) { return U.plural(n, 'falta', 'faltas'); };
  const SHOWN = 6;

  /** Cómo vas, en una frase. */
  function levelText(a) {
    if (a.limit == null) return a.needsTotal ? 'Falta saber cuántas clases hay para calcular tu límite.' : 'Sin límite de faltas puesto.';
    if (a.level === 'over') return 'Te has pasado del límite en ' + faltas(-a.left) + '.';
    if (a.level === 'none') return 'No te queda ninguna falta.';
    if (a.level === 'low') return 'Solo te ' + (a.left === 1 ? 'queda 1 falta.' : 'quedan ' + a.left + ' faltas.');
    return 'Te ' + (a.left === 1 ? 'queda 1 falta.' : 'quedan ' + a.left + ' faltas.');
  }
  const TONE = { over: 'danger', none: 'danger', low: 'warning', ok: 'success' };

  /** De dónde sale el límite (para que se pueda comprobar). */
  function limitText(s, a) {
    const at = s.attendance;
    if (at.max != null) return 'La guía permite ' + faltas(at.max) + (at.justifiedCount ? '' : ' sin justificar') + '.';
    if (at.minPct != null && a.total) {
      return 'Asistencia mínima del ' + U.fmtNum(at.minPct) + ' % sobre ' + U.plural(a.total, 'clase', 'clases') +
        (a.totalFrom === 'calendar' ? ' (las de tu calendario)' : '') + ': ' + faltas(a.limit) + ' como mucho' + (at.justifiedCount ? '' : ' sin justificar') + '.';
    }
    return '';
  }

  function absentOn(sid, date) {
    const s = S.subject(sid);
    return s ? s.absences.find(function (x) { return x.date === date; }) || null : null;
  }

  /* ── Apuntar, cambiar y borrar faltas ────────────────────── */

  function afterChange(sid, msg, undo) {
    const a = C.attendance(sid);
    ui.toast(msg + (a && a.limit != null ? '. ' + levelText(a) : ''), {
      type: a && (a.level === 'over' || a.level === 'none') ? 'error' : 'success',
      action: undo ? { label: 'Deshacer', onClick: undo } : null
    });
  }

  function remove(sid, aid) {
    const gone = S.deleteAbsence(sid, aid);
    if (gone) afterChange(sid, 'Falta quitada', function () { S.saveAbsence(sid, gone); });
  }

  function openAbsence(sid, id, d) {
    const s = S.subject(sid);
    if (!s) return;
    const prev = id ? s.absences.find(function (x) { return x.id === id; }) : null;
    d = d || {};
    const form = ui.form([
      { name: 'date', label: 'Día', type: 'date', required: true, width: 'half' },
      { name: 'justified', type: 'toggle', toggleLabel: 'Justificada', width: 'half' },
      { name: 'note', label: 'Nota', maxlength: 200, placeholder: 'Opcional: el motivo, o qué se dio ese día' }
    ], prev ? Object.assign({}, prev) : { date: d.date || U.todayKey(), justified: false, note: '' }, {
      onSubmit: function () { if (save()) m.close(true); }
    });
    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      const rec = S.saveAbsence(sid, Object.assign({ id: prev ? prev.id : null }, v));
      if (!rec) { ui.toast('No caben más faltas en esta asignatura', { type: 'error' }); return false; }
      if (prev) ui.toast('Falta guardada', { type: 'success' });
      else afterChange(sid, 'Falta apuntada', function () { S.deleteAbsence(sid, rec.id); });
      return true;
    }
    const m = ui.modal({
      title: prev ? 'Editar falta' : 'Apuntar falta', subtitle: s.name, size: 'sm', body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [
        prev ? { label: 'Eliminar', kind: 'danger-ghost', icon: 'trash', onClick: function () { remove(sid, prev.id); m.close(true); return false; } } : null,
        { spacer: true },
        { label: 'Cancelar', kind: 'ghost' },
        { label: prev ? 'Guardar' : 'Apuntar', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  /** Desde una clase del calendario: «No fui» / «Quitar la falta». */
  function toggleClass(e) {
    if (!e || !e.subjectId) return;
    const prev = absentOn(e.subjectId, e.date);
    if (prev) { remove(e.subjectId, prev.id); return; }
    const rec = S.saveAbsence(e.subjectId, { date: e.date });
    if (rec) afterChange(e.subjectId, 'Falta apuntada el ' + U.fmtDate(e.date), function () { S.deleteAbsence(e.subjectId, rec.id); });
  }

  /* ── Límite ──────────────────────────────────────────────── */

  function openLimit(sid) {
    const s = S.subject(sid);
    if (!s) return;
    const at = s.attendance;
    const inCal = S.events().filter(function (e) { return e.subjectId === sid && e.kind === 'class'; }).length;
    const type0 = at.max != null ? 'max' : at.minPct != null ? 'pct' : 'none';
    const form = ui.form([
      { name: 'type', label: 'Qué dice la guía docente', type: 'segmented', options: [
        { id: 'none', name: 'Sin límite' }, { id: 'max', name: 'Nº de faltas' }, { id: 'pct', name: '% de asistencia' }] },
      { name: 'max', label: 'Faltas permitidas', type: 'number', min: 0, max: 300, step: 1, inputmode: 'numeric', width: 'half',
        validate: function (v, all) { return all.type === 'max' && v == null ? 'Pon cuántas faltas se permiten.' : ''; } },
      { name: 'minPct', label: 'Asistencia mínima (%)', type: 'number', min: 1, max: 100, step: 1, inputmode: 'numeric', width: 'half',
        validate: function (v, all) { return all.type === 'pct' && v == null ? 'Pon el % mínimo de asistencia.' : ''; } },
      { name: 'total', label: 'Clases en total', type: 'number', min: 1, max: 500, step: 1, inputmode: 'numeric', width: 'half',
        hint: inCal ? 'Vacío: las ' + inCal + ' clases de esta asignatura en tu calendario.' : 'No hay clases de esta asignatura en el calendario: pon cuántas hay en el curso.',
        validate: function (v, all) { return all.type === 'pct' && v == null && !inCal ? 'Pon cuántas clases hay (o añádelas al calendario).' : ''; } },
      { name: 'justifiedCount', type: 'toggle', toggleLabel: 'Las faltas justificadas también cuentan' }
    ], { type: type0, max: at.max, minPct: at.minPct, total: at.total, justifiedCount: at.justifiedCount }, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v, api) { if (name === 'type') shows(api, v.type); }
    });
    function shows(api, type) {
      api.show('max', type === 'max');
      api.show('minPct', type === 'pct');
      api.show('total', type === 'pct');
      api.show('justifiedCount', type !== 'none');
    }
    shows(form, type0);
    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      S.setAttendance(sid, {
        max: v.type === 'max' ? v.max : null,
        minPct: v.type === 'pct' ? v.minPct : null,
        total: v.type === 'pct' ? v.total : null,
        justifiedCount: v.justifiedCount
      });
      const a = C.attendance(sid);
      ui.toast(a.limit != null ? 'Límite guardado: ' + faltas(a.limit) + '. ' + levelText(a) : 'Sin límite de faltas', { type: 'success' });
      return true;
    }
    const m = ui.modal({
      title: 'Límite de faltas', subtitle: s.name, size: 'sm', body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }]
    });
  }

  /* ── Piezas ──────────────────────────────────────────────── */

  function absRow(sid, x) {
    return el('button', { type: 'button', class: 'abrow', on: { click: function () { openAbsence(sid, x.id); } } }, [
      el('span', { class: 'abrow__date', text: U.fmtDate(x.date) }),
      el('span', { class: 'abrow__note', text: x.note }),
      x.justified ? ui.badge('Justificada', 'neutral') : null
    ]);
  }

  function openList(sid) {
    const s = S.subject(sid);
    if (!s) return;
    ui.modal({
      title: 'Faltas', subtitle: s.name, size: 'sm', live: true,
      body: function () {
        const cur = S.subject(sid);
        return cur && cur.absences.length
          ? el('div', { class: 'rows rows--tight' }, cur.absences.slice().reverse().map(function (x) { return absRow(sid, x); }))
          : el('p', { class: 'muted', text: 'No hay faltas apuntadas.' });
      },
      actions: [{ spacer: true }, { label: 'Cerrar', kind: 'ghost' }]
    });
  }

  /** Tarjeta de la asignatura (pestaña Resumen). */
  function card(s) {
    const a = C.attendance(s.id);
    const action = [
      ui.iconButton('sliders', 'Límite de faltas', function () { openLimit(s.id); }, { size: 'sm' }),
      ui.button('Falta', { icon: 'plus', size: 'sm', kind: 'ghost', title: 'Apuntar una falta', onClick: function () { openAbsence(s.id); } })
    ];
    if (a.limit == null && !a.absences && !a.needsTotal) {
      return ui.card({
        title: 'Asistencia', icon: 'calendar', action: action,
        body: el('div', { class: 'stack stack--tight' }, [
          el('p', { class: 'muted small', text: 'Pon el límite de la guía docente (faltas o % de asistencia) y apunta las clases a las que no vas: te avisará antes de pasarte. También desde la clase, en el calendario.' }),
          el('div', null, ui.button('Poner límite', { size: 'sm', icon: 'sliders', onClick: function () { openLimit(s.id); } }))
        ])
      });
    }
    const recent = s.absences.slice(-SHOWN).reverse();
    const fill = a.limit ? Math.min(1, a.counted / a.limit) : a.limit === 0 && a.counted ? 1 : 0;
    return ui.card({
      title: 'Asistencia', icon: 'calendar', action: action,
      body: el('div', { class: 'stack stack--tight' }, [
        el('p', { class: 'att__big' }, [
          el('strong', { text: String(a.counted) }),
          el('span', { class: 'muted', text: a.limit != null ? ' de ' + faltas(a.limit) + ' permitidas' : ' ' + (a.counted === 1 ? 'falta' : 'faltas') })
        ]),
        a.limit != null ? el('div', { class: 'meter meter--' + (TONE[a.level] || 'accent'), role: 'img', 'aria-label': a.counted + ' de ' + a.limit + ' faltas' },
          el('div', { class: 'meter__fill', style: { width: Math.round(fill * 100) + '%' } })) : null,
        el('p', { class: 'small att__level att__level--' + (a.level || 'none-set'), text: levelText(a) }),
        a.limit != null ? el('p', { class: 'small muted', text: limitText(s, a) + (!s.attendance.justifiedCount && a.justified ? ' Tienes ' + U.plural(a.justified, 'justificada', 'justificadas') + ', que no cuentan.' : '') }) : null,
        a.pct != null ? el('p', { class: 'small muted', text: 'Según tu calendario has ido a ' + Math.round(a.pct * a.held) + ' de ' + U.plural(a.held, 'clase', 'clases') + ' (' + U.pct(a.pct) + ').' }) : null,
        recent.length ? el('div', { class: 'rows rows--tight' }, recent.map(function (x) { return absRow(s.id, x); })) : null,
        s.absences.length > SHOWN ? el('div', null, ui.button('Ver las ' + s.absences.length, { size: 'sm', kind: 'ghost', onClick: function () { openList(s.id); } })) : null
      ])
    });
  }

  /** Para el inicio: asignaturas cerca del límite o pasadas. null si no hay ninguna. */
  function dashCard() {
    const list = C.attendanceAlerts();
    if (!list.length) return null;
    return ui.card({
      title: 'Asistencia', icon: 'calendar', meta: String(list.length), flush: true,
      body: el('div', { class: 'rows' }, list.map(function (x) {
        return el('a', { class: 'sjrow', href: UOS.router.subjectHref(x.subject.id) }, [
          el('span', { class: 'sjrow__name' }, [ui.dot(U.colorHex(x.subject.color)), el('span', { text: x.subject.name })]),
          el('span', { class: 'sjrow__meta att__level att__level--' + x.a.level, text: levelText(x.a) })
        ]);
      }))
    });
  }

  UOS.feature.attendance = { card, dashCard, openAbsence, openLimit, toggleClass, absentOn, levelText };
})();
