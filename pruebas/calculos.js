/* University OS — pruebas de los cálculos, con casos hechos a mano.
   Los resultados esperados están calculados aparte (la cuenta va en cada caso), no
   copiados de la app: si un cambio estropea una media, aquí se ve antes de publicar.

   Cómo se pasan: abre pruebas/index.html con doble clic (o Comprobar-version.ps1,
   que las pasa solo). No tocan tus datos: la base de datos es de mentira. */
(function () {
  'use strict';

  const S = UOS.store, C = UOS.calc, U = UOS.utils;
  const results = [];
  let group = '';

  function near(a, b) { return a != null && b != null && Math.abs(a - b) < 0.0005; }
  function check(name, got, want) {
    const ok = typeof want === 'number' ? typeof got === 'number' && near(got, want) : got === want;
    results.push({ group: group, name: name, ok: ok, got: got, want: want });
  }
  /** Cada caso empieza sin datos. */
  function test(name, fn) {
    group = name;
    S.subjects().forEach(function (s) { S.deleteSubject(s.id); });
    S.deleteMany('records', S.records().map(function (r) { return r.id; }));
    S.updateSettings({ degreeCredits: null, targetAverage: null, creditsByType: {}, maxCalls: null });
    try { fn(); } catch (err) { results.push({ group: name, name: 'se ha parado', ok: false, got: String(err && err.message || err), want: 'sin errores' }); }
  }
  const subject = function (d) { return S.saveSubject(Object.assign({ name: 'Prueba', color: U.SUBJECT_COLORS[0].id }, d || {})); };
  const mark = function (s, d) {
    return S.saveAssessment(Object.assign({ subjectId: s.id, type: 'exam', title: 'Nota', maxGrade: 10, status: 'done', unitIds: [] }, d));
  };
  const record = function (d) { return S.saveRecord(Object.assign({ name: 'Aprobada', year: '2025-26' }, d)); };

  /* ── Expediente ──────────────────────────────────────────── */

  test('Media del expediente', function () {
    // (6 × 8 + 6 × 5 + 9 × 7) ÷ 21 = 141 ÷ 21 = 6,714
    record({ grade: 8, credits: 6 }); record({ grade: 5, credits: 6 }); record({ grade: 7, credits: 9 });
    const t = C.transcript();
    check('ponderada por créditos', t.avg, 6.7143);
    check('sin ponderar: (8 + 5 + 7) ÷ 3', t.simple, 6.6667);
    check('créditos aprobados', t.credits, 21);
  });

  test('Reconocidas, sin créditos y matrículas', function () {
    record({ grade: 9, credits: 6, honors: true });      // la MH cuenta con su nota: 9
    record({ grade: 6, credits: 6 });
    record({ recognized: true, credits: 6 });            // cuenta en créditos, no en la media
    record({ grade: 10, credits: null });                // sin créditos no pondera
    const t = C.transcript();
    check('media: (9 × 6 + 6 × 6) ÷ 12', t.avg, 7.5);
    check('créditos: 6 + 6 + 6', t.credits, 18);
    check('matrículas de honor', t.honors, 1);
    check('reconocidas', t.recognized, 1);
  });

  test('Una reconocida nunca entra en la media', function () {
    record({ grade: 6, credits: 6 });
    record({ recognized: true, grade: 10, credits: 6 });
    check('la media sigue siendo 6', C.transcript().avg, 6);
  });

  test('Expediente vacío', function () {
    const t = C.transcript();
    check('sin media (no un cero)', t.avg, null);
    check('cero créditos', t.credits, 0);
  });

  /* ── Media final y media objetivo ────────────────────────── */

  test('Media final según lo que saques', function () {
    S.updateSettings({ degreeCredits: 240 });
    record({ grade: 6, credits: 60 }); record({ grade: 7, credits: 60 });
    const t = C.transcript();
    check('créditos que quedan', t.remaining, 120);
    // (60 × 6 + 60 × 7 + 120 × 8) ÷ 240 = 1740 ÷ 240
    check('con un 8 en lo que queda', C.finalAverage(t, 8), 7.25);
    check('con un 5 en lo que queda: 1380 ÷ 240', C.finalAverage(t, 5), 5.75);
  });

  test('Media final con reconocidas', function () {
    S.updateSettings({ degreeCredits: 120 });
    record({ grade: 8, credits: 30 }); record({ recognized: true, credits: 30 });
    // Quedan 60. Las reconocidas no ponderan: (30 × 8 + 60 × 7) ÷ 90 = 660 ÷ 90
    check('las reconocidas no bajan ni suben la media', C.finalAverage(C.transcript(), 7), 7.3333);
  });

  test('Media objetivo', function () {
    S.updateSettings({ degreeCredits: 240, targetAverage: 7 });
    record({ grade: 6, credits: 60 }); record({ grade: 6, credits: 60 });
    // (7 × 240 − 6 × 120) ÷ 120 = 8
    const g = C.targetAverage();
    check('media que hace falta', g.need, 8);
    check('se puede', g.level, 'need');
    S.updateSettings({ targetAverage: 8.5 });            // haría falta un 11
    check('avisa si es imposible', C.targetAverage().level, 'impossible');
    check('lo máximo posible: (720 + 1200) ÷ 240', C.targetAverage().max, 8);
  });

  /* ── Nota de una asignatura ──────────────────────────────── */

  const SCHEME = [{ id: 'ex', name: 'Examen', weight: 60, minGrade: 4 }, { id: 'pr', name: 'Prácticas', weight: 40 }];

  test('Nota provisional', function () {
    const s = subject({ evaluation: SCHEME });
    mark(s, { componentId: 'pr', grade: 8 });
    const ev = C.evaluation(s.id);
    check('solo cuenta lo calificado', ev.current, 8);
    check('va calificado un 40 %', ev.gradedW, 40);
    check('sin nota final todavía', ev.final === undefined, true);
    const need = C.simulate(ev, {}).needs[0];
    // (500 − 40 × 8) ÷ 60 = 3 → pero el mínimo del examen es 4
    check('para aprobar manda el mínimo del bloque', need.need, 4);
    check('para el 7: (700 − 320) ÷ 60, redondeado hacia arriba', C.simulate(ev, {}).needs[1].need, 6.34);
  });

  test('Nota final', function () {
    const s = subject({ evaluation: SCHEME });
    mark(s, { componentId: 'ex', grade: 6 }); mark(s, { componentId: 'pr', grade: 9 });
    const ev = C.evaluation(s.id);
    check('0,6 × 6 + 0,4 × 9', ev.final, 7.2);
    check('aprobada', ev.passed, true);
  });

  test('Mínimo de un bloque', function () {
    const s = subject({ evaluation: SCHEME });
    mark(s, { componentId: 'ex', grade: 3 }); mark(s, { componentId: 'pr', grade: 10 });
    const ev = C.evaluation(s.id);
    check('la media da 5,8', ev.final, 5.8);
    check('pero suspende por el mínimo', ev.passed, false);
  });

  test('Bloques con varias notas', function () {
    const s = subject({ evaluation: [{ id: 'a', name: 'Parciales', weight: 100 }] });
    mark(s, { componentId: 'a', grade: 6 }); mark(s, { componentId: 'a', grade: 14, maxGrade: 20 });
    check('a partes iguales, y 14 de 20 es un 7', C.evaluation(s.id).final, 6.5);
    const p = subject({ evaluation: [{ id: 'a', name: 'Parciales', weight: 100 }] });
    mark(p, { componentId: 'a', grade: 5, weight: 30 }); mark(p, { componentId: 'a', grade: 8, weight: 70 });
    check('con pesos propios: 0,3 × 5 + 0,7 × 8', C.evaluation(p.id).final, 7.1);
  });

  test('Pesos que no suman 100', function () {
    const s = subject({ evaluation: [{ id: 'a', name: 'Examen', weight: 50 }] });
    mark(s, { componentId: 'a', grade: 9 });
    check('no da nota final', C.evaluation(s.id).final === undefined, true);
  });

  test('Redondeo del aprobado', function () {
    const s = subject({ evaluation: [{ id: 'a', name: 'Examen', weight: 100 }] });
    mark(s, { componentId: 'a', grade: 4.99 });
    check('4,99 es suspenso', C.evaluation(s.id).passed, false);
    check('en palabras: 4,99', C.gradeLabel(4.99), 'Suspenso');
    check('5', C.gradeLabel(5), 'Aprobado');
    check('7', C.gradeLabel(7), 'Notable');
    check('9', C.gradeLabel(9), 'Sobresaliente');
  });

  /* ── Extraordinaria ──────────────────────────────────────── */

  test('Extraordinaria', function () {
    const s = subject({ evaluation: SCHEME });
    mark(s, { componentId: 'ex', grade: 3 }); mark(s, { componentId: 'pr', grade: 8 });
    const ev = C.evaluation(s.id);
    // Guardan prácticas: (500 − 40 × 8) ÷ 60 = 3, pero el examen exige un 4
    const r = C.extraNeed(ev, new Set(['pr']), 5);
    check('guardando prácticas, manda el mínimo', r.need, 4);
    check('avisa de que es por el mínimo', r.atMin, true);
    check('para un 7: (700 − 320) ÷ 60', C.extraNeed(ev, new Set(['pr']), 7).need, 6.3333);
    check('sin guardar nada, un 5 en todo', C.extraNeed(ev, new Set(), 5).need, 5);
    check('guardar un bloque bajo el mínimo no sirve', C.extraNeed(ev, new Set(['ex']), 5).possible, false);
  });

  test('Extraordinaria imposible', function () {
    const s = subject({ evaluation: [{ id: 'ex', name: 'Examen', weight: 30 }, { id: 'pr', name: 'Prácticas', weight: 70 }] });
    mark(s, { componentId: 'ex', grade: 2 }); mark(s, { componentId: 'pr', grade: 2 });
    // (500 − 70 × 2) ÷ 30 = 12
    const r = C.extraNeed(C.evaluation(s.id), new Set(['pr']), 5);
    check('haría falta un 12', r.need, 12);
    check('y lo dice', r.possible, false);
  });

  /* ── Medias de trabajos, asistencia y examen ─────────────── */

  const PARTS = [
    { id: 'tr', name: 'Trabajos y entregas', weight: 30, grade: 8, fixed: true },
    { id: 'as', name: 'Asistencia a clase', weight: 10, grade: 9, fixed: true },
    { id: 'ex', name: 'Examen', weight: 60 }
  ];

  test('Medias puestas a mano', function () {
    const s = subject({ evaluation: PARTS });
    const ev = C.evaluation(s.id);
    check('lo que llevas: (30 × 8 + 10 × 9) ÷ 40', ev.current, 8.25);
    // (500 − 330) ÷ 60 = 2,833 → 2,84
    check('para aprobar en el examen', C.simulate(ev, {}).needs[0].need, 2.84);
    S.saveSubject({ id: s.id, evaluation: PARTS.map(function (p) { return p.id === 'ex' ? Object.assign({}, p, { grade: 5.5, fixed: true }) : p; }) });
    check('final: 0,3 × 8 + 0,1 × 9 + 0,6 × 5,5', C.evaluation(s.id).final, 6.6);
  });

  test('La media a mano manda sobre la calculada', function () {
    const s = subject({ evaluation: PARTS });
    mark(s, { type: 'assignment', componentId: 'tr', grade: 4 }); mark(s, { type: 'assignment', componentId: 'tr', grade: 6 });
    check('cuenta el 8 escrito', C.kindGrades(s.id).work.grade, 8);
    S.saveSubject({ id: s.id, evaluation: PARTS.map(function (p) { return p.id === 'tr' ? Object.assign({}, p, { grade: null }) : p; }) });
    check('al borrarla vuelve la calculada: (4 + 6) ÷ 2', C.kindGrades(s.id).work.grade, 5);
    check('sin nota de examen no se inventa', C.kindGrades(s.id).exam.grade, null);
  });

  test('Medias por tipo con varios bloques', function () {
    const s = subject({ evaluation: [{ id: 'p1', name: 'Parcial 1', weight: 20, grade: 5 }, { id: 'p2', name: 'Examen final', weight: 40, grade: 8 }, { id: 'pr', name: 'Prácticas', weight: 40, grade: 7 }] });
    check('exámenes: (20 × 5 + 40 × 8) ÷ 60', C.kindGrades(s.id).exam.grade, 7);
    check('prácticas son trabajos', C.kindGrades(s.id).work.grade, 7);
    check('no hay asistencia', C.kindGrades(s.id).attendance.grade, null);
  });

  test('Asignatura arrastrada', function () {
    const s = subject({ evaluation: PARTS });
    mark(s, { componentId: 'ex', grade: 3 });
    S.carrySubject(s.id, { year: '2025-26', grade: 4.2, fresh: true, keep: ['tr'], blocks: [{ id: 'tr', name: 'Trabajos y entregas', grade: 8 }, { id: 'ex', name: 'Examen', grade: 3 }] });
    const c = C.evaluation(s.id).comps;
    check('guarda los trabajos', c[0].grade, 8);
    check('y consta que son de otro curso', c[0].kept, true);
    check('el examen empieza de cero', c[2].grade, null);
    check('queda apuntado el curso anterior', S.subject(s.id).attempts.length, 1);
  });

  /* ── Asignaturas que se repiten ──────────────────────────── */

  test('Convocatorias', function () {
    const s = subject({});
    check('primera vez: nada que contar', C.calls(s.id), null);
    S.saveSubject({ id: s.id, callsNow: 1, attempts: [{ id: 'c1', year: '2024-25', calls: 2 }, { id: 'c2', year: '2025-26', calls: 1, noShow: true }] });
    check('gastadas: 2 + 1 + 1', C.calls(s.id).used, 4);
    check('sin máximo no dice cuántas quedan', C.calls(s.id).left, null);
    S.updateSettings({ maxCalls: 6 });
    check('quedan 6 − 4', C.calls(s.id).left, 2);
    S.saveSubject({ id: s.id, attempts: [{ id: 'c1', year: '2024-25' }] });
    check('avisa de los cursos sin indicar', C.calls(s.id).unknown, 1);
  });

  test('Por debajo del mínimo', function () {
    const s = subject({ evaluation: [{ id: 'ex', name: 'Examen', weight: 60, minGrade: 5 }, { id: 'pr', name: 'Prácticas', weight: 40, minGrade: 4 }] });
    mark(s, { componentId: 'ex', grade: 3 });
    S.saveAssessment({ subjectId: s.id, componentId: 'ex', type: 'exam', title: 'Segundo', maxGrade: 10, status: 'pending', unitIds: [] });
    mark(s, { componentId: 'pr', grade: 7 });
    const b = C.belowMin();
    check('solo el examen', b.length, 1);
    // (3 + x) ÷ 2 = 5 → x = 7
    check('necesita en el segundo', b[0].need, 7);
    check('todavía llega', b[0].possible, true);
  });

  test('Material del curso pasado', function () {
    const s = subject({});
    S.addUnits(s.id, ['Tema A', 'Tema B', 'Tema C']);
    const u = S.units(s.id);
    S.setUnitStatus(u[0].id, 'studied');
    const marks = {}; marks[u[2].id] = 'old'; marks[u[0].id] = 'ok';
    S.saveSubject({ id: s.id, reuse: marks });
    check('el tema que ya no vale no cuenta', C.subjectProgress(s.id).total, 2);
    check('progreso: 1 de 2', C.subjectProgress(s.id).pct, 0.5);
    check('pero no se borra', S.units(s.id).length, 3);
  });

  /* ── Copias ──────────────────────────────────────────────── */

  test('Copia con medias a mano', function () {
    subject({ evaluation: PARTS });
    const back = S.parseBackup(JSON.stringify(S.exportData()));
    const c = Array.from(back.state.subjects.values())[0].evaluation;
    check('la media llega como puesta a mano', c[0].fixed, true);
    check('y la que no tiene nota, sin marcar', c[2].fixed, false);
  });

  test('Copia de seguridad', function () {
    const s = subject({ name: 'Con copia', credits: 6, evaluation: SCHEME });
    mark(s, { componentId: 'ex', grade: 7 }); record({ name: 'Álgebra', grade: 8.25, credits: 6 });
    const back = S.parseBackup(JSON.stringify(S.exportData()));
    check('asignaturas', back.counts.subjects, 1);
    check('evaluaciones', back.counts.assessments, 1);
    check('expediente', back.counts.records, 1);
    check('la nota llega igual', Array.from(back.state.records.values())[0].grade, 8.25);
  });

  UOS.pruebas = { results: results, failed: results.filter(function (r) { return !r.ok; }) };

  /* ── Resultado en la página ──────────────────────────────── */

  const box = typeof document !== 'undefined' && document.getElementById && document.getElementById('resultado');
  if (!box) return;
  const el = U.el, bad = UOS.pruebas.failed.length;
  const show = function (v) { return typeof v === 'number' ? U.fmtNum(v, 4) : v == null ? 'nada' : v === true ? 'sí' : v === false ? 'no' : String(v); };
  box.appendChild(el('p', { class: 'note-box' + (bad ? ' note-box--warning' : '') }, el('strong', {
    text: bad ? 'Fallan ' + bad + ' de ' + results.length + ' comprobaciones: no publiques todavía.' : 'Las ' + results.length + ' comprobaciones salen bien.' })));
  Array.from(new Set(results.map(function (r) { return r.group; }))).forEach(function (g) {
    box.appendChild(el('section', { class: 'card' }, [
      el('div', { class: 'card__head' }, el('h2', { class: 'card__title', text: g })),
      el('div', { class: 'card__body' }, el('table', { class: 'table rtable' }, el('tbody', null, results.filter(function (r) { return r.group === g; }).map(function (r) {
        return el('tr', null, [el('td', { class: 'rtable__name', text: r.name }), el('td', { class: 'num', text: show(r.got) }),
          el('td', { class: 'num' }, UOS.ui.badge(r.ok ? 'Bien' : 'Debería ser ' + show(r.want), r.ok ? 'success' : 'danger'))]);
      }))))
    ]));
  });
})();
