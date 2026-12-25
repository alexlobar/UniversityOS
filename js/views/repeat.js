/* University OS — lo propio de una asignatura que se repite: las convocatorias que
   llevas gastadas y qué te sirve del material del curso pasado. Las convocatorias las
   escribes tú (cada universidad las cuenta a su manera): la app solo suma. */
(function () {
  'use strict';

  const U = UOS.utils, S = UOS.store, C = UOS.calc, ui = UOS.ui, I = UOS.icons, el = U.el;
  UOS.feature = UOS.feature || {};

  /* ── Convocatorias ───────────────────────────────────────── */

  /** «3 de 6 convocatorias gastadas: te quedan 3». k: calc.calls() */
  function callsText(k) {
    if (!k.used && k.unknown) return 'Convocatorias sin indicar';
    const spent = k.max != null ? k.used + ' de ' + k.max + ' convocatorias gastadas' : U.plural(k.used, 'convocatoria gastada', 'convocatorias gastadas');
    // Si falta por indicar algún curso, lo que queda es como mucho eso.
    const most = k.unknown ? 'como mucho ' : '';
    const left = k.left == null ? '' : k.left === 0 ? ': no te queda ninguna' : k.left === 1 ? ': ' + most + 'te queda 1' + (most ? '' : ', la última') : ': ' + most + 'te quedan ' + k.left;
    return spent + left + (k.unknown ? ' (falta indicar ' + U.plural(k.unknown, 'curso', 'cursos') + ')' : '');
  }

  /** Aviso solo con datos completos: la última convocatoria o ninguna. */
  function callsBadge(s) {
    const k = C.calls(s.id);
    if (!k || k.left == null || k.unknown || k.left > 1) return null;
    return ui.badge(k.left ? 'Última convocatoria' : 'Sin convocatorias', 'danger');
  }

  function callsLine(s) {
    const k = C.calls(s.id);
    return el('div', { class: 'calls-line' }, [
      el('span', { class: 'small' + (k && k.left != null && k.left <= 1 && !k.unknown ? ' is-low' : ' muted'), text: k ? callsText(k) : 'Convocatorias sin indicar' }),
      ui.button('Convocatorias', { size: 'sm', kind: 'ghost', icon: 'flag', onClick: function () { openCalls(s.id); } })
    ]);
  }

  function openCalls(sid) {
    const s = S.subject(sid);
    if (!s) return;
    const count = { type: 'number', min: 0, max: 4, step: 1, inputmode: 'numeric', width: 'third' };
    const whole = function (v) { return v != null && v % 1 ? 'Tiene que ser un número entero.' : ''; };
    const values = { now: s.callsNow, max: S.settings().maxCalls };
    const fields = s.attempts.map(function (a, i) {
      values['a' + i] = a.calls;
      return Object.assign({ name: 'a' + i, label: (a.year || 'Curso sin indicar') + (a.noShow ? ' (no presentado)' : ''), validate: whole }, count);
    });
    fields.push(
      Object.assign({ name: 'now', label: 'Este curso, hasta hoy', validate: whole }, count),
      { type: 'heading', label: 'Máximo en tu universidad', hint: 'Lo dicen las normas de permanencia. Vale para todas tus asignaturas.' },
      { name: 'max', label: 'Convocatorias por asignatura', type: 'number', min: 1, max: 20, step: 1, inputmode: 'numeric', width: 'half', validate: whole }
    );
    const form = ui.form(fields, values, { onSubmit: function () { if (save()) m.close(true); } });
    function save() {
      if (!form.validate()) return false;
      const cur = S.subject(sid);
      if (!cur) return true;
      const v = form.get();
      const by = new Map(s.attempts.map(function (a, i) { return [a.id, v['a' + i]]; }));
      S.saveSubject({ id: sid, callsNow: v.now, attempts: cur.attempts.map(function (a) { return by.has(a.id) ? Object.assign({}, a, { calls: by.get(a.id) }) : a; }) });
      S.updateSettings({ maxCalls: v.max });
      const k = C.calls(sid);
      ui.toast(k ? callsText(k) : 'Guardado', { type: 'success' });
      return true;
    }
    const m = ui.modal({
      title: 'Convocatorias', subtitle: s.name, size: 'sm',
      body: el('div', { class: 'stack stack--tight' }, [
        el('p', { class: 'muted small', text: 'Cuántas gastaste cada curso (ordinaria y extraordinaria son dos). Pon solo las que cuentan: en muchas universidades, si no te presentas no se gasta.' }), form.node]),
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }]
    });
  }

  /* ── Material del curso pasado ───────────────────────────── */

  /* La marca va en la asignatura ({ idDelMaterial: 'ok' | 'check' | 'old' }), no en cada tema o
     apunte: así no cambia su fecha de edición. Los temas que ya no valen salen de los recuentos. */
  const markOf = function (sid, id) { const s = S.subject(sid); return (s && s.reuse[id]) || ''; };

  function groups(sid) {
    return [
      { name: 'Temas', kind: 'units', items: S.units(sid).map(function (u) { return { id: u.id, title: u.title, at: u.createdAt }; }) },
      { name: 'Documentos', kind: 'documents', items: S.documents(sid).map(function (d) { return { id: d.id, title: d.name, at: d.createdAt }; }) },
      { name: 'Apuntes', kind: 'notes', items: S.notes(sid).map(function (n) { return { id: n.id, title: n.title || n.body.trim().slice(0, 60) || 'Sin título', at: n.createdAt }; }) }
    ].filter(function (g) { return g.items.length; });
  }

  function badge(sid, id) {
    const t = U.byId(U.REUSE, markOf(sid, id));
    if (!t) return null;
    const b = ui.badge(t.name, t.tone);
    b.classList.add('is-reuse');         // en el móvil también se ve en la lista de temas
    return b;
  }

  function setMark(sid, id, v) {
    const s = S.subject(sid);
    if (!s) return;
    const all = Object.assign({}, s.reuse);
    if (v) all[id] = v; else delete all[id];
    S.saveSubject({ id: sid, reuse: all });
  }

  /** Para el menú de un tema, documento o apunte marcado «Revisar». null si no lo está. */
  function menuItem(sid, id) {
    return markOf(sid, id) === 'check' ? { label: 'Ya revisado: me vale', icon: 'check', onClick: function () { setMark(sid, id, 'ok'); } } : null;
  }

  /** En el resumen de una asignatura que repites. null si no toca. */
  function reuseCard(s) {
    const items = [].concat.apply([], groups(s.id).map(function (g) { return g.items; }));
    const n = function (v) { return items.filter(function (x) { return s.reuse[x.id] === v; }).length; };
    const c = { ok: n('ok'), check: n('check'), old: n('old') };
    if (!items.length || (!s.attempts.length && !(c.ok + c.check + c.old))) return null;
    // Sin decidir: lo que ya estaba cuando se apuntó el último curso. Lo que añades después es de este.
    const last = s.attempts.length ? s.attempts.reduce(function (m, a) { return Math.max(m, a.at); }, 0) : 0;
    const todo = items.filter(function (x) { return !s.reuse[x.id] && x.at <= last; }).length;
    const parts = [c.ok ? c.ok + (c.ok === 1 ? ' te vale' : ' te valen') : '', c.check ? c.check + ' por revisar' : '', c.old ? c.old + (c.old === 1 ? ' ya no vale' : ' ya no valen') : '', todo ? todo + ' sin decidir' : ''].filter(Boolean);
    if (!parts.length) return null;
    return ui.card({
      title: 'Material del curso pasado', icon: 'folder',
      body: el('div', { class: 'stack stack--tight' }, [
        el('p', { text: parts.join(' · ') }),
        el('div', null, ui.button(todo ? 'Decidir qué me vale' : 'Cambiar', { size: 'sm', icon: 'check', kind: todo ? 'primary' : 'secondary', onClick: function () { openReuse(s.id); } }))
      ])
    });
  }

  function openReuse(sid) {
    const s = S.subject(sid);
    if (!s) return;
    const gs = groups(sid);
    if (!gs.length) { ui.toast('Esta asignatura aún no tiene temas, documentos ni apuntes.'); return; }
    const picks = new Map();
    const reset = el('input', { type: 'checkbox' });
    const body = el('div', { class: 'stack' }, [
      el('p', { class: 'muted small', text: 'Marca qué te sirve al repetir. No se borra nada: los temas que ya no valen dejan de contar en el progreso, el plan y los repasos.' }),
      gs.map(function (g) {
        const sels = g.items.map(function (x) {
          const sel = el('select', { class: 'input select input--sm', 'aria-label': x.title },
            [el('option', { value: '', text: 'Sin marcar' })].concat(U.REUSE.map(function (t) { return el('option', { value: t.id, text: t.name }); })));
          sel.value = s.reuse[x.id] || '';
          picks.set(x.id, sel);
          return sel;
        });
        return el('section', { class: 'reuse' }, [
          el('div', { class: 'group-head' }, [el('h3', { text: g.name }), el('span', { class: 'muted', text: String(g.items.length) }), el('span', { class: 'reuse__space' }),
            ui.button('Lo que falta me vale', { size: 'sm', kind: 'ghost', onClick: function () { sels.forEach(function (x) { if (!x.value) x.value = 'ok'; }); } })]),
          g.items.map(function (x, i) { return el('div', { class: 'reuse__row' }, [el('span', { class: 'reuse__name', text: x.title }), sels[i]]); })
        ]);
      }),
      gs[0].kind === 'units' ? el('label', { class: 'check' }, [reset, el('span', { class: 'check__box' }, I.get('check', 12)),
        el('span', { class: 'check__label', text: 'Volver a poner «Sin empezar» los temas que me valen y los que hay que revisar' })]) : null
    ]);
    const read = function () {
      const out = {};
      picks.forEach(function (sel, id) { if (sel.value) out[id] = sel.value; });
      return out;
    };
    const initial = JSON.stringify(read());
    function save() {
      const before = S.subject(sid);
      if (!before) return true;
      const marks = read();
      const units = reset.checked ? S.units(sid).filter(function (u) { return (marks[u.id] === 'ok' || marks[u.id] === 'check') && u.status !== 'pending'; }) : [];
      S.saveSubject({ id: sid, reuse: marks });
      units.forEach(function (u) { S.setUnitStatus(u.id, 'pending'); });
      ui.toast('Material del curso pasado, guardado', { type: 'success', action: { label: 'Deshacer', onClick: function () {
        const now = Date.now();
        S.saveSubject({ id: sid, reuse: before.reuse });
        S.restoreMany('units', units.map(function (u) { return Object.assign({}, u, { updatedAt: now }); }));
      } } });
      return true;
    }
    ui.modal({
      title: 'Material del curso pasado', subtitle: s.name, body: body,
      beforeClose: UOS.feature.subjects.discardGuard({ isDirty: function () { return reset.checked || JSON.stringify(read()) !== initial; } }),
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }]
    });
  }

  UOS.feature.repeat = { callsText, callsBadge, callsLine, openCalls, badge, menuItem, reuseCard, openReuse };
})();
