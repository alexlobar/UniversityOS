/* University OS — medias puestas a mano: la nota de trabajos, asistencia a clase y
   examen de una asignatura, cada una con su peso, sin tener que dar de alta cada
   entrega. Pensado también para las que se repiten: se puede usar la media que te
   guardan de otro curso y apuntar los cursos anteriores aunque no estuvieran en la app.
   La media escrita a mano manda sobre la calculada; al borrarla vuelve la calculada. */
(function () {
  'use strict';

  const U = UOS.utils, S = UOS.store, C = UOS.calc, ui = UOS.ui, I = UOS.icons, el = U.el;
  UOS.feature = UOS.feature || {};

  const fmt = function (n) { return U.fmtNum(n, 2); };
  const r2 = function (n) { return Math.round(n * 100) / 100; };
  const show = function (n) { return n == null ? '' : String(n).replace('.', ','); };
  const num = function (v) { const t = String(v == null ? '' : v).replace(',', '.').trim(); return t === '' ? null : Number(t); };
  const inRange = function (v, max) { return v == null || (v >= 0 && v <= max); };

  /** La media de ese bloque en el último curso en que la hubo: { grade, year } o null. */
  function previous(s, name) {
    const kind = U.gradeKind(name);
    for (let i = s.attempts.length - 1; i >= 0; i--) {
      const bs = s.attempts[i].blocks.filter(function (b) { return b.grade != null; });
      const same = bs.find(function (b) { return U.norm(b.name) === U.norm(name); });
      const ofKind = kind ? bs.filter(function (b) { return U.gradeKind(b.name) === kind; }) : [];
      const hit = same || (ofKind.length === 1 ? ofKind[0] : null);
      if (hit) return { grade: hit.grade, year: s.attempts[i].year };
    }
    return null;
  }

  /* ── Copiar el reparto de otra asignatura ────────────────── */

  /** Botón con las asignaturas que tienen reparto (también archivadas). null si no hay ninguna. */
  function schemeButton(sid, onPick) {
    const list = S.subjects().filter(function (x) { return x.id !== sid && x.evaluation.some(function (c) { return c.weight > 0; }); })
      .sort(function (a, b) { return a.archived - b.archived; });
    if (!list.length) return null;
    const b = ui.button('Copiar de otra asignatura', { size: 'sm', icon: 'book', title: 'Los mismos bloques, pesos y mínimos; las notas no se copian', onClick: function (ev) {
      ui.menu(ev.currentTarget, list.map(function (x) {
        return { label: x.name, hint: x.evaluation.map(function (c) { return U.fmtNum(c.weight || 0); }).join(' / ') + ' %', onClick: function () { onPick(x); } };
      }));
    } });
    b.setAttribute('aria-haspopup', 'menu');
    return b;
  }

  /* ── Las medias de este curso ────────────────────────────── */

  function open(sid) {
    const s = S.subject(sid);
    if (!s) return;
    const all = S.assessments(sid);
    const loose = all.filter(function (a) { return !a.componentId; });
    const att = C.attendance(sid);

    // Una fila por bloque de la guía, más las de trabajos, asistencia y examen que falten.
    const rows = s.evaluation.map(function (c) { return { c: c, linked: all.filter(function (a) { return a.componentId === c.id; }) }; });
    U.GRADE_KINDS.forEach(function (k) {
      if (rows.length < 20 && !rows.some(function (r) { return U.gradeKind(r.c.name) === k.id; })) {
        rows.push({ isNew: true, linked: [], c: { id: U.uid(), name: k.name, weight: null, minGrade: null, grade: null, fixed: false, kept: false } });
      }
    });
    // Evaluaciones sin bloque que se pueden meter en el suyo (solo si hay un bloque de ese tipo y nada más que uno).
    rows.forEach(function (r) {
      const kind = U.gradeKind(r.c.name);
      const only = rows.filter(function (x) { return U.gradeKind(x.c.name) === kind; }).length === 1;
      r.adopt = only && (kind === 'work' || kind === 'exam') ? loose.filter(function (a) { return C.isExam(a) === (kind === 'exam'); }) : [];
    });
    const nAdopt = rows.reduce(function (n, r) { return n + r.adopt.length; }, 0);
    // Marcada solo la primera vez y si no la repites: las que quedan sin bloque pueden ser de otro curso.
    const adoptBox = nAdopt ? el('input', { type: 'checkbox', checked: !s.evaluation.length && !s.attempts.length }) : null;

    const out = el('div', { class: 'avg__out', 'aria-live': 'polite' });
    const error = el('p', { class: 'evedit__error', hidden: true, role: 'alert' });

    const list = el('div', { class: 'avg__list' });
    function build(r) {
      const c = r.c;
      // Con evaluaciones y sin media a mano, la casilla va vacía: lo que cuenta es lo calculado.
      r.auto = r.linked.length > 0 && !c.fixed;
      r.was = r.auto ? null : c.grade;
      const input = function (label, value, ph) {
        const i = el('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: ph || '—', 'aria-label': label + ' de ' + c.name });
        i.value = show(value);
        return i;
      };
      r.grade = input('Media', r.was);
      r.weight = input('Peso en %', c.weight);
      r.min = input('Nota mínima', c.minGrade);
      r.keptIn = el('input', { type: 'checkbox', checked: !!c.kept });
      r.keptBox = el('label', { class: 'check avg__kept' }, [r.keptIn, el('span', { class: 'check__box' }, I.get('check', 12)), el('span', { class: 'check__label', text: 'Me la guardan de otro curso' })]);
      r.hint = el('p', { class: 'field__hint avg__hint' });

      const chips = [];
      const use = function (label, v, kept) {
        chips.push(ui.button(label, { size: 'sm', kind: 'ghost', onClick: function () { r.grade.value = show(v); r.keptIn.checked = kept; paint(); } }));
      };
      const prev = previous(s, c.name);
      if (prev) use('Usar el ' + fmt(prev.grade) + (prev.year ? ' de ' + prev.year : ' del curso anterior'), prev.grade, true);
      if (U.gradeKind(c.name) === 'attendance' && att && att.pct != null) {
        use('Usar mi asistencia: ' + U.pct(att.pct) + ' = ' + fmt(r2(att.pct * 10)), r2(att.pct * 10), false);
      }
      const col = function (label, node) { return el('div', { class: 'avg__col' }, [el('span', { class: 'avg__label', 'aria-hidden': 'true', text: label }), node]); };
      r.node = el('div', { class: 'avg__row' }, [
        el('div', { class: 'avg__name' }, [el('strong', { text: c.name }), r.hint]),
        col('Media', r.grade), col('Peso %', r.weight), col('Mínimo', r.min),
        el('div', { class: 'avg__extra' }, [r.keptBox, chips])
      ]);
      list.appendChild(r.node);
    }
    rows.forEach(build);

    /** Pesos y mínimos de otra asignatura: por nombre o por tipo; los bloques que falten se añaden. */
    function useScheme(src) {
      const kindCount = function (names, k) { return names.filter(function (x) { return U.gradeKind(x) === k; }).length; };
      src.evaluation.forEach(function (c) {
        const kind = U.gradeKind(c.name);
        let r = rows.find(function (x) { return U.norm(x.c.name) === U.norm(c.name); });
        if (!r && kind && kindCount(src.evaluation.map(function (x) { return x.name; }), kind) === 1 && kindCount(rows.map(function (x) { return x.c.name; }), kind) === 1) {
          r = rows.find(function (x) { return U.gradeKind(x.c.name) === kind; });
        }
        if (!r) {
          if (rows.length >= 20) return;
          r = { isNew: true, linked: [], adopt: [], c: { id: U.uid(), name: c.name, weight: null, minGrade: null, grade: null, fixed: false, kept: false } };
          rows.push(r);
          build(r);
        }
        r.weight.value = show(c.weight);
        r.min.value = show(c.minGrade);
      });
      paint();
    }

    const adopting = function () { return !!adoptBox && adoptBox.checked; };
    const linkedOf = function (r) { return adopting() ? r.linked.concat(r.adopt) : r.linked; };
    /** El bloque tal como quedaría al guardar. */
    function draft(r) {
      const grade = num(r.grade.value);
      const linked = linkedOf(r);
      const auto = grade == null && linked.length > 0;
      return Object.assign({}, r.c, {
        weight: num(r.weight.value), minGrade: num(r.min.value),
        // Sin media a mano se conserva la que tuviera guardada el bloque: no se usa, pero no se pierde.
        grade: auto && r.auto ? r.c.grade : grade,
        // A mano solo si la has escrito tú: si no se toca, sigue como estaba.
        fixed: grade != null && (grade !== r.was || r.c.fixed || linked.length > 0),
        kept: grade != null && r.keptIn.checked
      });
    }
    const isBlank = function (r) { return r.isNew && num(r.grade.value) == null && num(r.weight.value) == null; };
    const bad = function (r) {
      return [[r.grade, 10], [r.weight, 100], [r.min, 10]].some(function (x) { return !inRange(num(x[0].value), x[1]); });
    };

    function paint() {
      error.hidden = true;
      rows.forEach(function (r) {
        const g = num(r.grade.value), linked = linkedOf(r);
        const b = C.block(Object.assign({}, r.c, { weight: 1, grade: null, fixed: false }), linked);
        const has = b.grade != null;
        r.grade.placeholder = has ? fmt(b.grade) : '—';
        r.keptBox.hidden = g == null;
        r.hint.textContent = !linked.length ? '' : g != null
          ? 'Cuenta la tuya' + (has ? ', no la calculada (' + fmt(b.grade) + ')' : '') + '. Bórrala para volver a calcularla.'
          : has ? 'Calculada con ' + b.graded + ' de ' + U.plural(linked.length, 'evaluación', 'evaluaciones') + '. Si escribes otra, cuenta la tuya.'
            : U.plural(linked.length, 'evaluación', 'evaluaciones') + ' sin nota todavía.';
        r.hint.hidden = !r.hint.textContent;
        [[r.grade, 10], [r.weight, 100], [r.min, 10]].forEach(function (x) { x[0].classList.toggle('is-invalid', !inRange(num(x[0].value), x[1])); });
      });
      U.clear(out);
      if (rows.some(bad)) { out.appendChild(el('p', { class: 'muted', text: 'Las medias y los mínimos van de 0 a 10; los pesos, de 0 a 100 %.' })); return; }
      const ev = C.combine(rows.filter(function (r) { return !isBlank(r); }).map(function (r) { return C.block(draft(r), linkedOf(r)); }));
      if (!ev.weightSum) { out.appendChild(el('p', { class: 'muted', text: 'Pon cuánto pesa cada parte (lo dice la guía docente) y verás la nota que sale.' })); return; }
      const line = function (big, text) { out.appendChild(el('p', null, [big != null ? ui.gradeTag(big) : null, el('span', { text: (big != null ? ' ' : '') + text })])); };
      if (!ev.valid) {
        line(null, 'Los pesos suman ' + U.fmtNum(ev.weightSum, 2) + ' %. Tienen que sumar 100 % para sacar la nota final.');
      } else if (ev.final != null) {
        line(ev.final, 'Nota final' + (ev.passed ? ', aprobada.' : ev.fails.length ? ', pero sin llegar al mínimo en ' + ev.fails.map(function (c) { return c.name; }).join(', ') + ': no se aprueba.' : ', suspendida.'));
      } else {
        if (ev.current != null) line(ev.current, 'de media en el ' + U.fmtNum(ev.gradedW, 1) + ' % de la nota que ya tienes.');
        const sim = C.simulate(ev, {});
        if (sim && sim.mode === 'need' && ev.current != null && !sim.fails.length) {
          const n = sim.needs[0];
          line(null, n.possible ? (n.need > 0 ? 'Para aprobar necesitas un ' + fmt(n.need) + ' en «' + sim.comp.name + '».' : 'Ya tienes el aprobado, saques lo que saques en «' + sim.comp.name + '».')
            : 'Ni con un 10 en «' + sim.comp.name + '» llegas al 5.');
        } else line(null, 'Falta la nota de ' + ev.pending.map(function (c) { return '«' + c.name + '»'; }).join(', ') + '.');
      }
    }

    /** Reparte el 100 % entre las partes con algo escrito (o entre todas, si no hay nada). */
    function even() {
      const used = rows.filter(function (r) { return !isBlank(r) || (adopting() && r.adopt.length); });
      const list = used.length ? used : rows;
      const each = Math.floor(10000 / list.length);
      list.forEach(function (r, i) { r.weight.value = show((each + (i === 0 ? 10000 - each * list.length : 0)) / 100); });
      paint();
    }

    const body = el('div', { class: 'avg' }, [
      el('p', { class: 'muted small', text: 'Escribe la media (sobre 10) y lo que pesa cada parte. Deja vacía la que aún no tengas y borra el peso de la que no se evalúe.' }),
      list,
      el('div', { class: 'btn-row' }, [ui.button('Repartir a partes iguales', { size: 'sm', icon: 'layers', onClick: even }), schemeButton(sid, useScheme)]),
      adoptBox ? el('label', { class: 'check' }, [adoptBox, el('span', { class: 'check__box' }, I.get('check', 12)),
        el('span', { class: 'check__label', text: 'Contar en su parte ' + (nAdopt === 1 ? 'la evaluación que tienes sin bloque' : 'las ' + nAdopt + ' evaluaciones que tienes sin bloque') })]) : null,
      out, error
    ]);
    body.addEventListener('input', paint);
    body.addEventListener('change', paint);
    paint();
    const snap = function () { return JSON.stringify([rows.map(function (r) { return [r.grade.value, r.weight.value, r.min.value, r.keptIn.checked]; }), adopting()]); };
    const initial = snap();

    function save() {
      if (rows.some(bad)) { error.textContent = 'Hay algún número fuera de rango.'; error.hidden = false; return false; }
      const before = S.subject(sid);
      if (!before) return true;
      const used = rows.filter(function (r) { return !isBlank(r); });
      const moved = adopting() ? [].concat.apply([], used.map(function (r) { return r.adopt.map(function (a) { return { a: a, id: r.c.id }; }); })) : [];
      S.saveSubject({ id: sid, evaluation: used.map(draft) });
      moved.forEach(function (x) { S.saveAssessment({ id: x.a.id, componentId: x.id }); });
      ui.toast('Medias guardadas', { type: 'success', action: { label: 'Deshacer', onClick: function () {
        const now = Date.now();
        S.restore('subjects', Object.assign({}, before, { updatedAt: now }));
        S.restoreMany('assessments', moved.map(function (x) { return Object.assign({}, x.a, { updatedAt: now }); }));
      } } });
      return true;
    }

    const guard = UOS.feature.subjects.discardGuard({ isDirty: function () { return snap() !== initial; } });
    const m = ui.modal({
      title: 'Medias de trabajos, asistencia y examen', subtitle: s.name, body: body, beforeClose: guard,
      actions: [
        { label: 'Curso anterior', kind: 'ghost', icon: 'refresh', onClick: async function () {
          if (!(await guard())) return false;
          openAttempt(sid, null, true);
        } },
        { spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }
      ]
    });
    body.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.matches('input[type="text"]')) { ev.preventDefault(); if (save()) m.close(true); }
    });
  }

  /* ── Un curso anterior de una asignatura que repites ─────── */

  function yearBefore() {
    const a = Number(UOS.feature.course.currentYear().slice(0, 4)) - 1;
    return a + '-' + String((a + 1) % 100).padStart(2, '0');
  }

  /** Alta o cambio de un curso en que no la aprobaste (aid: el que se cambia). back: al guardar, vuelve a las medias. */
  function openAttempt(sid, aid, back) {
    const s = S.subject(sid);
    if (!s) return;
    const x = aid ? s.attempts.find(function (a) { return a.id === aid; }) : null;
    if (!x && s.attempts.length >= 20) { ui.toast('Ya hay 20 cursos anteriores apuntados.'); return; }
    const blocks = (x ? x.blocks : []).map(function (b) { return { name: b.name, grade: b.grade }; });
    U.GRADE_KINDS.forEach(function (k) {
      if (blocks.length < 20 && !blocks.some(function (b) { return U.gradeKind(b.name) === k.id; })) blocks.push({ name: k.name, grade: null });
    });
    const values = x ? { year: x.year, noShow: x.noShow, grade: x.grade, absences: x.absences || null, calls: x.calls } : { year: yearBefore(), noShow: false };
    blocks.forEach(function (b, i) { values['b' + i] = b.grade; });
    const form = ui.form([
      { name: 'year', label: 'Curso', required: true, width: 'third', placeholder: '2025-26', maxlength: 12,
        validate: function (v) {
          const y = U.academicYear(v);
          if (!y) return 'Escríbelo como 2025-26.';
          return s.attempts.some(function (a) { return a !== x && a.year === y; }) ? 'Ese curso ya está apuntado.' : '';
        } },
      { name: 'grade', label: 'Nota final (opcional)', type: 'number', min: 0, max: 10, step: 0.01, inputmode: 'decimal', width: 'third' },
      { name: 'noShow', label: 'Convocatoria', type: 'toggle', toggleLabel: 'No presentado', width: 'third' },
      { type: 'heading', label: 'Medias de ese curso', hint: 'Sobre 10. Las que no sepas, vacías. Luego podrás usar en este curso las que te guarden.' }
    ].concat(blocks.map(function (b, i) {
      return { name: 'b' + i, label: b.name, type: 'number', min: 0, max: 10, step: 0.01, inputmode: 'decimal', width: 'third' };
    }), [{ name: 'absences', label: 'Faltas de ese curso', type: 'number', min: 0, max: 400, step: 1, inputmode: 'numeric', width: 'third' },
    { name: 'calls', label: 'Convocatorias gastadas', type: 'number', min: 0, max: 4, step: 1, inputmode: 'numeric', width: 'third' }]), values, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v, api) { api.show('grade', !v.noShow); }
    });
    form.show('grade', !values.noShow);

    function put(list) { S.saveSubject({ id: sid, attempts: list }); }
    function save() {
      if (!form.validate()) return false;
      const cur = S.subject(sid);
      if (!cur) return true;
      const v = form.get();
      const rec = Object.assign({}, x || { id: U.uid(), at: Date.now() }, {
        year: v.year, noShow: v.noShow, grade: v.noShow ? null : v.grade, absences: v.absences || 0, calls: v.calls,
        blocks: blocks.map(function (b, i) { return { name: b.name, grade: v['b' + i] }; }).filter(function (b) { return b.grade != null; })
      });
      put(cur.attempts.filter(function (a) { return a.id !== rec.id; }).concat([rec]));
      ui.toast(x ? 'Curso anterior actualizado' : 'Curso ' + rec.year + ' apuntado: ahora consta que la repites', { type: 'success',
        action: rec.blocks.length && !back ? { label: 'Usar sus medias', onClick: function () { open(sid); } } : null });
      if (back) open(sid);
      return true;
    }
    function remove() {
      const cur = S.subject(sid);
      if (!cur) return;
      put(cur.attempts.filter(function (a) { return a.id !== x.id; }));
      ui.toast('Curso anterior quitado', { action: { label: 'Deshacer', onClick: function () {
        const now = S.subject(sid);
        if (now) put(now.attempts.concat([x]));
      } } });
    }
    const m = ui.modal({
      title: x ? 'Curso anterior' : 'Añadir un curso anterior', subtitle: s.name, body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [
        x ? { label: 'Quitar', kind: 'danger-ghost', icon: 'trash', onClick: remove } : null,
        { spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: x ? 'Guardar' : 'Añadir', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  UOS.feature.averages = { open, openAttempt, schemeButton };
})();
