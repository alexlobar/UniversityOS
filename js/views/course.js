/* University OS — cerrar el curso: decidir de una vez qué pasa con cada asignatura
   activa (aprobada → expediente; suspendida → se arrastra al curso siguiente; sigue;
   archivar) y pasar al curso nuevo. No se borra nada y se puede deshacer.
   Las asignaturas arrastradas guardan cada intento (curso, nota, bloques, faltas). */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const f1 = function (n) { return U.fmtNum(n, 1); };
  const f2 = function (n) { return U.fmtNum(n, 2); };
  const r2 = function (n) { return Math.round(n * 100) / 100; };

  const CHOICES = [
    { id: 'pass', name: 'Aprobada' }, { id: 'carry', name: 'Suspendida' }, { id: 'keep', name: 'Sigue' }, { id: 'archive', name: 'Archivar' }
  ];
  const CHOICE_HINT = {
    pass: 'Pasa al expediente con la nota del acta y se archiva (no se borra nada).',
    carry: 'La arrastras al curso que viene: sigue activa y se guarda este intento (nota, bloques y faltas).',
    keep: 'No cambia nada: es anual o aún te queda una convocatoria.',
    archive: 'Deja de salir en el inicio sin pasar al expediente (por ejemplo, si anulaste la matrícula).'
  };

  /** Curso en marcha: el de Ajustes o, si no está puesto, el que toca por la fecha (de septiembre a agosto). */
  function currentYear() {
    const y = U.academicYear(S.settings().academicYear);
    if (y) return y;
    const d = new Date();
    const a = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
    return a + '-' + String((a + 1) % 100).padStart(2, '0');
  }

  const nth = function (n) { return n + '.ª matrícula'; };
  /** La matrícula en la que va (1 + los cursos que se arrastró). */
  function enrolment(s) { return s.attempts.length + 1; }

  /** Lo que dicen las notas de la app de una asignatura, y qué se propone hacer. */
  function status(s) {
    const rec = S.recordOf(s.id);
    if (rec) return { text: 'Ya está en tu expediente' + (rec.grade != null ? ' con un ' + f2(rec.grade) : '') + '.', def: 'archive', inRecord: true };
    const ev = C.evaluation(s.id);
    if (ev && ev.final != null) {
      const g = r2(ev.final);
      if (ev.passed) return { text: 'Con tus notas: ' + f2(g) + ', aprobada.', def: 'pass', grade: g };
      return {
        text: 'Con tus notas: ' + f2(g) + (ev.fails.length ? ', sin llegar al mínimo en ' + ev.fails.map(function (c) { return c.name; }).join(', ') : '') + ': suspendida.',
        def: 'carry', grade: g < 5 ? g : null
      };
    }
    if (ev && ev.current != null) return { text: 'Nota provisional ' + f2(ev.current) + ', con el ' + U.fmtNum(ev.gradedW, 0) + ' % calificado.', def: 'keep' };
    return { text: 'Sin notas en la app.', def: 'keep' };
  }

  /** Notas de cada bloque tal como están ahora (para guardarlas en el intento). */
  function blockGrades(sid) {
    const ev = C.evaluation(sid);
    return ev ? ev.comps.map(function (c) { return { id: c.id, name: c.name, grade: c.grade != null ? r2(c.grade) : null }; }) : [];
  }

  /* ── El asistente ────────────────────────────────────────── */

  function open() {
    const list = S.subjects({ archived: false });
    if (!list.length) { ui.toast('No hay asignaturas activas que cerrar.'); return; }
    const year = currentYear();
    const rows = list.map(function (s) {
      const st = status(s);
      const blocks = blockGrades(s.id).filter(function (b) { return b.grade != null; });
      const fields = [
        { name: 'choice', type: 'segmented', options: st.inRecord ? CHOICES.filter(function (c) { return c.id !== 'pass'; }) : CHOICES, hint: CHOICE_HINT[st.def] },
        { name: 'passGrade', label: 'Nota del acta', type: 'number', min: 5, max: 10, step: 0.01, inputmode: 'decimal', width: 'third',
          validate: function (v, all) { return all.choice === 'pass' && v == null ? 'Pon la nota.' : ''; } },
        { name: 'noShow', type: 'toggle', toggleLabel: 'No presentado', width: 'third' },
        { name: 'failGrade', label: 'Nota (opcional)', type: 'number', min: 0, max: 4.99, step: 0.01, inputmode: 'decimal', width: 'third' },
        { name: 'calls', label: 'Convocatorias gastadas', type: 'number', min: 0, max: 4, step: 1, inputmode: 'numeric', width: 'third', hint: 'Este curso, las que cuenten.' },
        { name: 'fresh', type: 'toggle', toggleLabel: 'Empezar de cero el curso que viene',
          hint: 'Los bloques vuelven a estar sin nota, los exámenes y entregas hechos dejan de contar para la nota (siguen en la lista) y las faltas empiezan de cero. Lo de ahora queda guardado en el intento.' }
      ];
      if (blocks.length) {
        fields.push({ name: 'keep', label: 'Te guardan la nota de', type: 'checklist',
          options: blocks.map(function (b) { return { id: b.id, name: b.name + ' (' + f2(b.grade) + ')' }; }) });
      }
      const form = ui.form(fields, { choice: st.def, passGrade: st.def === 'pass' ? st.grade : null, failGrade: st.def === 'carry' ? st.grade : null, noShow: false, calls: s.callsNow, fresh: true, keep: [] }, {
        onChange: function (name, v, api) { sync(api, v); }
      });
      function sync(api, v) {
        api.show('passGrade', v.choice === 'pass');
        api.show('noShow', v.choice === 'carry');
        api.show('failGrade', v.choice === 'carry' && !v.noShow);
        api.show('calls', v.choice === 'carry');
        api.show('fresh', v.choice === 'carry');
        if (blocks.length) api.show('keep', v.choice === 'carry' && v.fresh);
        const hint = api.field ? api.field('choice') : null;
        const h = hint && hint.querySelector ? hint.querySelector('.field__hint') : null;
        if (h) h.textContent = CHOICE_HINT[v.choice] || '';
      }
      sync(form, form.get());
      const hex = U.colorHex(s.color);
      const node = el('section', { class: 'close-row', style: { '--c': hex } }, [
        el('div', { class: 'close-row__head' }, [
          ui.dot(hex),
          el('strong', { class: 'close-row__name', text: s.name }),
          s.credits != null ? el('span', { class: 'muted small', text: f1(s.credits) + ' ECTS' }) : null,
          s.attempts.length ? ui.badge(nth(enrolment(s)), 'warning') : null
        ]),
        el('p', { class: 'small muted close-row__status', text: st.text }),
        form.node
      ]);
      return { s: s, st: st, form: form, node: node };
    });

    const next = U.nextYear(year);
    const yearForm = ui.form([
      { name: 'advance', type: 'toggle', toggleLabel: 'Empezar el curso ' + next, hint: 'Cambia el curso de Ajustes → Perfil. Las asignaturas que pasan al expediente se guardan como del ' + year + '.' }
    ], { advance: true });

    const counts = { pass: 0, carry: 0, keep: 0 };
    rows.forEach(function (r) { if (counts[r.st.def] != null) counts[r.st.def]++; });
    const intro = el('div', { class: 'stack stack--tight' }, [
      el('p', { text: 'Decide qué pasa con cada asignatura activa. Lo propuesto sale de tus notas en la app; cámbialo si el acta dice otra cosa. No se borra nada.' }),
      el('p', { class: 'small muted', text: 'Con tus notas: ' + [U.plural(counts.pass, 'aprobada', 'aprobadas'), U.plural(counts.carry, 'suspendida', 'suspendidas'),
        U.plural(counts.keep, 'sin nota final', 'sin nota final')].join(' · ') + '.' })
    ]);

    const m = ui.modal({
      title: 'Cerrar el curso ' + year, size: 'lg',
      body: el('div', { class: 'stack' }, [intro, el('div', { class: 'close-list' }, rows.map(function (r) { return r.node; })), el('div', { class: 'close-year' }, yearForm.node)]),
      beforeClose: function () {
        const dirty = rows.some(function (r) { return r.form.isDirty(); });
        return dirty ? ui.confirm({ title: '¿Salir sin cerrar el curso?', message: 'Lo que has elegido no se guarda.', confirmLabel: 'Salir', danger: true }) : true;
      },
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Cerrar el curso', kind: 'primary', primary: true, onClick: function () { go(); return false; } }]
    });

    async function go() {
      let ok = true;
      rows.forEach(function (r) { if (!r.form.validate()) ok = false; });
      if (!ok) return;
      const plan = rows.map(function (r) { return { s: r.s, st: r.st, v: r.form.get() }; });
      const names = function (id) { return plan.filter(function (p) { return p.v.choice === id; }).map(function (p) { return p.s.name; }); };
      const advance = yearForm.get().advance;
      const details = [];
      if (names('pass').length) details.push('Al expediente: ' + names('pass').join(', ') + '.');
      if (names('carry').length) details.push('Las arrastras al curso que viene: ' + names('carry').join(', ') + '.');
      if (names('archive').length) details.push('Se archivan: ' + names('archive').join(', ') + '.');
      if (names('keep').length) details.push('Siguen igual: ' + names('keep').join(', ') + '.');
      if (advance) details.push('Curso: ' + year + ' → ' + next + '.');
      const yes = await ui.confirm({ title: 'Cerrar el curso ' + year, message: 'Esto es lo que va a pasar:', details: details,
        note: 'No se borra nada. Justo después podrás deshacerlo.', confirmLabel: 'Cerrar el curso' });
      if (!yes) return;
      apply(plan, year, advance ? next : '');
      m.close(true);
    }
  }

  function apply(plan, year, newYear) {
    const undo = { records: [], subjects: [], assessments: [], year: null };
    plan.forEach(function (p) {
      const s = S.subject(p.s.id);
      if (!s) return;
      const v = p.v;
      if (v.choice === 'pass') {
        const rec = S.saveRecord({ subjectId: s.id, name: s.name, code: s.code, credits: s.credits, semester: s.semester, level: s.level, year: year, grade: v.passGrade, recognized: false });
        if (rec) undo.records.push(rec.id);
        undo.subjects.push(s);
        S.saveSubject({ id: s.id, archived: true });
      } else if (v.choice === 'carry') {
        const before = S.carrySubject(s.id, {
          year: year, grade: v.noShow ? null : v.failGrade, noShow: v.noShow, calls: v.calls, blocks: blockGrades(s.id), fresh: v.fresh, keep: v.keep || []
        });
        if (before) { undo.subjects.push(before.subject); undo.assessments.push.apply(undo.assessments, before.assessments); }
      } else if (v.choice === 'archive') {
        undo.subjects.push(s);
        S.saveSubject({ id: s.id, archived: true });
      }
    });
    if (newYear) { undo.year = S.settings().academicYear; S.updateSettings({ academicYear: newYear }); }

    const n = function (id) { return plan.filter(function (p) { return p.v.choice === id; }).length; };
    const parts = [n('pass') ? U.plural(n('pass'), 'al expediente', 'al expediente') : '', n('carry') ? U.plural(n('carry'), 'arrastrada', 'arrastradas') : '',
      n('archive') ? U.plural(n('archive'), 'archivada', 'archivadas') : ''].filter(Boolean);
    ui.toast('Curso cerrado' + (parts.length ? ': ' + parts.join(', ') : '') + (newYear ? '. Ahora estás en ' + newYear + '.' : '.'), {
      type: 'success', duration: 12000,
      action: { label: 'Deshacer', onClick: function () { revert(undo); } }
    });
  }

  function revert(undo) {
    const now = Date.now();
    const bump = function (r) { return Object.assign({}, r, { updatedAt: now }); };
    if (undo.records.length) S.deleteMany('records', undo.records);
    if (undo.subjects.length) S.restoreMany('subjects', undo.subjects.map(bump));
    if (undo.assessments.length) S.restoreMany('assessments', undo.assessments.map(bump));
    if (undo.year != null) S.updateSettings({ academicYear: undo.year });
    ui.toast('Deshecho: todo está como antes de cerrar el curso.');
  }

  /* ── Piezas para otras pantallas ─────────────────────────── */

  function attemptText(x) {
    return (x.year || 'Curso sin indicar') + ': ' + (x.noShow ? 'no presentado' : x.grade != null ? f2(x.grade) : 'sin aprobar');
  }

  /** En el resumen de una asignatura arrastrada: sus intentos anteriores. null si no tiene. */
  function attemptsCard(s) {
    if (!s.attempts.length && !s.callsNow) return null;
    return ui.card({
      title: s.attempts.length ? 'Cursos anteriores' : 'Convocatorias', icon: 'refresh', meta: nth(enrolment(s)),
      action: ui.iconButton('plus', 'Añadir otro curso anterior', function () { UOS.feature.averages.openAttempt(s.id); }, { size: 'sm' }),
      body: el('div', { class: 'stack stack--tight' }, [s.attempts.slice().reverse().map(function (x) {
        const blocks = x.blocks.filter(function (b) { return b.grade != null; });
        return el('div', { class: 'attempt' }, [
          el('p', { class: 'attempt__head' }, [el('span', { text: attemptText(x) }), ui.iconButton('edit', 'Editar este curso', function () { UOS.feature.averages.openAttempt(s.id, x.id); }, { size: 'sm' })]),
          blocks.length ? el('p', { class: 'small muted', text: blocks.map(function (b) { return b.name + ' ' + f2(b.grade); }).join(' · ') }) : null,
          x.absences ? el('p', { class: 'small muted', text: U.plural(x.absences, 'falta', 'faltas') + ' ese curso' }) : null
        ]);
      }), UOS.feature.repeat.callsLine(s)])
    });
  }

  /** En el expediente: las asignaturas que arrastras de otros cursos. null si no hay. */
  function carriedCard() {
    const list = S.subjects({ archived: false }).filter(function (s) { return s.attempts.length && !S.recordOf(s.id); });
    if (!list.length) return null;
    const credits = list.reduce(function (n, s) { return n + (s.credits || 0); }, 0);
    return ui.card({
      title: 'Asignaturas que arrastras', icon: 'refresh', meta: credits ? f1(credits) + ' ECTS' : String(list.length), flush: true,
      body: el('div', { class: 'rows' }, list.map(function (s) {
        const last = s.attempts[s.attempts.length - 1];
        return el('a', { class: 'sjrow', href: UOS.router.subjectHref(s.id) }, [
          el('span', { class: 'sjrow__name' }, [ui.dot(U.colorHex(s.color)), el('span', { text: s.name })]),
          el('span', { class: 'sjrow__meta', text: nth(enrolment(s)) + ' · ' + attemptText(last) + (s.credits != null ? ' · ' + f1(s.credits) + ' ECTS' : '') })
        ]);
      }))
    });
  }

  /** Etiqueta para la tarjeta y la cabecera de la asignatura. null si es la primera matrícula. */
  function badge(s) { return s.archived ? null : [s.attempts.length ? ui.badge(nth(enrolment(s)), 'warning') : null, UOS.feature.repeat.callsBadge(s)]; }

  UOS.feature.course = { open, attemptsCard, carriedCard, badge, currentYear };
})();
