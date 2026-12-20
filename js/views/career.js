/* University OS — la carrera entera: plan de matrícula del curso que viene,
   notas de corte y requisitos, carga de cada cuatrimestre, resumen al cerrar un
   cuatrimestre, fechas de examen pegadas en bloque y el mapa de la carrera.
   Todo sale de lo que apunta el usuario; nada se inventa. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  const f1 = function (n) { return U.fmtNum(n, 1); };
  const f2 = function (n) { return U.fmtNum(n, 2); };

  function wAvg(list) {
    let w = 0, s = 0;
    list.forEach(function (r) { if (!r.recognized && r.grade != null && r.credits) { w += r.credits; s += r.credits * r.grade; } });
    return w > 0 ? s / w : null;
  }
  const sumCredits = function (list) { return list.reduce(function (n, x) { return n + (x.credits || 0); }, 0); };

  /* ── 3 y 4. Planes de matrícula (hasta tres) ──────────────── */

  const PLANS = ['A', 'B', 'C'];
  function planName(id) { return (S.settings().enrolPlanNames || {})[id] || 'Plan ' + id; }
  function activePlan() { return S.settings().enrolPlanActive || 'A'; }
  function planItems(id) { return S.settings().enrolPlan.filter(function (x) { return x.plan === id; }); }

  /** Créditos del plan por periodo; una anual cuenta la mitad en cada cuatrimestre. */
  function planTotals(list) {
    const tot = { all: 0, '1C': 0, '2C': 0, none: 0, n: list.length };
    list.forEach(function (x) {
      const c = x.credits || 0;
      tot.all += c;
      if (x.semester === '1C') tot['1C'] += c;
      else if (x.semester === '2C') tot['2C'] += c;
      else if (x.semester === 'anual') { tot['1C'] += c / 2; tot['2C'] += c / 2; }
      else tot.none += c;
    });
    tot.heavy = Math.abs(tot['1C'] - tot['2C']) < 0.01 ? null : tot['1C'] > tot['2C'] ? '1.er cuatrimestre' : '2.º cuatrimestre';
    return tot;
  }

  function openPlanner() {
    const next = U.nextYear(UOS.feature.course.currentYear());
    let tab = activePlan();
    const all = function () { return S.settings().enrolPlan.slice(); };
    const mine = function () { return all().filter(function (x) { return x.plan === tab; }); };
    const setMine = function (list) { S.updateSettings({ enrolPlan: all().filter(function (x) { return x.plan !== tab; }).concat(list) }); };
    const patch = function (id, p) { S.updateSettings({ enrolPlan: all().map(function (x) { return x.id === id ? Object.assign({}, x, p) : x; }) }); };
    const add = function (rows) {
      setMine(mine().concat(rows.map(function (r) { return Object.assign({ plan: tab }, r); })).slice(0, 40));
    };

    function tabs(api) {
      const used = PLANS.filter(function (k) { return planItems(k).length; });
      const list = PLANS.map(function (k) { return [k, planName(k), planItems(k).length]; });
      if (used.length >= 2) list.push(['cmp', 'Comparar', null]);
      return el('div', { class: 'seg seg--tabs', role: 'tablist', 'aria-label': 'Planes' }, list.map(function (x) {
        return el('button', { type: 'button', class: 'seg__btn' + (tab === x[0] ? ' is-on' : ''), role: 'tab', 'aria-selected': String(tab === x[0]),
          'data-focus-key': 'pt-' + x[0], on: { click: function () { tab = x[0]; api.refresh(); } } },
          [x[1] + (x[0] === activePlan() ? ' ✓' : ''), x[2] != null ? el('span', { class: 'seg__count', text: String(x[2]) }) : null]);
      }));
    }

    function summary(tot) {
      return el('div', { class: 'plan-sum' }, [
        el('div', { class: 'plan-sum__item' }, [el('strong', { text: f1(tot.all) }), el('span', { text: 'ECTS en total' })]),
        el('div', { class: 'plan-sum__item' + (tot.heavy === '1.er cuatrimestre' ? ' is-heavy' : '') }, [el('strong', { text: f1(tot['1C']) }), el('span', { text: '1.er cuatrimestre' })]),
        el('div', { class: 'plan-sum__item' + (tot.heavy === '2.º cuatrimestre' ? ' is-heavy' : '') }, [el('strong', { text: f1(tot['2C']) }), el('span', { text: '2.º cuatrimestre' })]),
        tot.none ? el('div', { class: 'plan-sum__item' }, [el('strong', { text: f1(tot.none) }), el('span', { text: 'sin periodo' })]) : null
      ]);
    }

    function compareView() {
      const used = PLANS.filter(function (k) { return planItems(k).length; });
      const tots = used.map(function (k) { return planTotals(planItems(k)); });
      const names = used.map(function (k) { return planItems(k).map(function (x) { return U.norm(x.name); }); });
      const line = function (label, fn) {
        return el('tr', null, [el('th', { scope: 'row', text: label })].concat(tots.map(function (t, i) { return el('td', { text: fn(t, i) }); })));
      };
      const only = used.map(function (k, i) {
        const others = names.filter(function (_, j) { return j !== i; });
        return planItems(k).filter(function (x) { return others.every(function (o) { return o.indexOf(U.norm(x.name)) < 0; }); }).map(function (x) { return x.name; });
      });
      return el('div', { class: 'stack' }, [
        el('div', { class: 'table-wrap' }, el('table', { class: 'table cmp-table' }, [
          el('thead', null, el('tr', null, [el('th', { text: '' })].concat(used.map(function (k) { return el('th', { scope: 'col', text: planName(k) + (k === activePlan() ? ' ✓' : '') }); })))),
          el('tbody', null, [
            line('Asignaturas', function (t) { return String(t.n); }),
            line('ECTS en total', function (t) { return f1(t.all); }),
            line('1.er cuatrimestre', function (t) { return f1(t['1C']) + ' ECTS'; }),
            line('2.º cuatrimestre', function (t) { return f1(t['2C']) + ' ECTS'; }),
            line('Más cargado', function (t) { return t.heavy || 'Iguales'; }),
            line('Solo en este plan', function (t, i) { return only[i].length ? only[i].join(', ') : '—'; })
          ])
        ])),
        el('p', { class: 'small muted', text: 'El plan con ✓ es el que usas: el que sale en el mapa de la carrera. Las anuales cuentan la mitad en cada cuatrimestre.' })
      ]);
    }

    function planView(api) {
      const list = mine();
      const carried = S.subjects({ archived: false }).filter(function (s) {
        return s.attempts.length && !S.recordOf(s.id) && !list.some(function (x) { return x.subjectId === s.id; });
      });
      const others = PLANS.filter(function (k) { return k !== tab && planItems(k).length; });
      const nameIn = el('input', { class: 'input', value: planName(tab), maxlength: 40, 'aria-label': 'Nombre del plan', 'data-focus-key': 'pl-name-' + tab });
      nameIn.addEventListener('change', function () {
        const names = Object.assign({}, S.settings().enrolPlanNames);
        names[tab] = nameIn.value.trim();
        S.updateSettings({ enrolPlanNames: names });
      });
      const rows = list.map(function (x) {
        const name = el('input', { class: 'input', value: x.name, maxlength: 160, 'aria-label': 'Asignatura', 'data-focus-key': 'pl-n-' + x.id });
        name.addEventListener('change', function () { if (name.value.trim()) patch(x.id, { name: name.value.trim() }); });
        const cr = el('input', { class: 'input', type: 'number', min: 0, max: 60, step: 0.5, value: x.credits != null ? String(x.credits) : '', placeholder: 'ECTS', 'aria-label': 'Créditos', 'data-focus-key': 'pl-c-' + x.id });
        cr.addEventListener('change', function () { const v = parseFloat(cr.value.replace(',', '.')); patch(x.id, { credits: isFinite(v) ? v : null }); });
        const sem = el('select', { class: 'input select', 'aria-label': 'Periodo', 'data-focus-key': 'pl-s-' + x.id }, U.SEMESTERS.map(function (o) { return el('option', { value: o.id, text: o.id ? o.name : 'Periodo' }); }));
        sem.value = x.semester;
        sem.addEventListener('change', function () { patch(x.id, { semester: sem.value }); });
        const lev = el('select', { class: 'input select', 'aria-label': 'Curso', 'data-focus-key': 'pl-l-' + x.id }, U.LEVELS.map(function (o) { return el('option', { value: o.id, text: o.id ? o.name : 'Curso' }); }));
        lev.value = x.level;
        lev.addEventListener('change', function () { patch(x.id, { level: lev.value }); });
        const sub = x.subjectId && S.subject(x.subjectId);
        return el('div', { class: 'plrow' + (sub && sub.attempts.length ? ' is-carried' : '') }, [
          name, cr, sem, lev,
          ui.iconButton('trash', 'Quitar del plan', function () { setMine(mine().filter(function (y) { return y.id !== x.id; })); }, { size: 'sm', focusKey: 'pl-x-' + x.id })
        ]);
      });
      const tot = planTotals(list);
      return el('div', { class: 'stack' }, [
        el('div', { class: 'plan-head' }, [nameIn,
          tab === activePlan() ? ui.badge('Plan que usas', 'success')
            : ui.button('Usar este plan', { size: 'sm', icon: 'check', title: 'El plan elegido sale en el mapa de la carrera', onClick: function () { S.updateSettings({ enrolPlanActive: tab }); } })]),
        list.length ? summary(tot) : null,
        tot.heavy ? el('p', { class: 'small', text: 'El más cargado es el ' + tot.heavy + ' (las anuales cuentan la mitad en cada uno).' }) : null,
        list.length ? el('div', { class: 'plrows' }, rows) : el('p', { class: 'muted', text: 'Este plan está vacío.' }),
        el('div', { class: 'tt-actions' }, [
          ui.button('Añadir asignatura', { icon: 'plus', size: 'sm', onClick: function () { add([{ id: U.uid(), name: 'Asignatura nueva', credits: 6, semester: '', level: '', subjectId: null }]); } }),
          carried.length ? ui.button('Añadir las que arrastras (' + carried.length + ')', { icon: 'refresh', size: 'sm', onClick: function () {
            add(carried.map(function (s) { return { id: U.uid(), name: s.name, credits: s.credits, semester: s.semester, level: s.level, subjectId: s.id }; }));
          } }) : null
        ].concat(others.map(function (k) {
          return ui.button('Copiar ' + planName(k), { icon: 'layers', size: 'sm', title: 'Añadir aquí las asignaturas de ' + planName(k), onClick: function () {
            const have = mine().map(function (x) { return U.norm(x.name); });
            add(planItems(k).filter(function (x) { return have.indexOf(U.norm(x.name)) < 0; }).map(function (x) { return Object.assign({}, x, { id: U.uid() }); }));
          } });
        })))
      ]);
    }

    ui.modal({
      title: 'Planes de matrícula ' + next, size: 'lg', live: true,
      body: function (api) {
        return el('div', { class: 'stack' }, [
          el('p', { class: 'small muted', text: 'Hasta tres planes para el curso que viene (por ejemplo, uno ligero y otro completo). Los cambios se guardan solos.' }),
          tabs(api),
          tab === 'cmp' ? compareView() : planView(api)
        ]);
      },
      actions: [
        { label: 'Vaciar este plan', kind: 'danger-ghost', onClick: function () {
          if (tab === 'cmp') return false;
          const prev = mine();
          if (!prev.length) return false;
          setMine([]);
          ui.toast(planName(tab) + ' vaciado', { action: { label: 'Deshacer', onClick: function () { S.updateSettings({ enrolPlan: S.settings().enrolPlan.concat(prev) }); } } });
          return false;
        } },
        { spacer: true },
        { label: 'Crear las asignaturas', kind: 'secondary', icon: 'plus', onClick: function () { createFromPlan(tab === 'cmp' ? activePlan() : tab); return false; } },
        { label: 'Hecho', kind: 'primary', primary: true }
      ]
    });
  }

  async function createFromPlan(planId) {
    const list = planItems(planId).filter(function (x) { return !x.subjectId || !S.subject(x.subjectId); });
    if (!list.length) { ui.toast('No hay asignaturas nuevas en ' + planName(planId) + ': las que arrastras ya existen.'); return; }
    const ok = await ui.confirm({ title: 'Crear ' + U.plural(list.length, 'asignatura', 'asignaturas') + ' de ' + planName(planId),
      message: 'Se crean como asignaturas activas, con su curso, periodo y créditos.', details: list.map(function (x) { return x.name; }), confirmLabel: 'Crear' });
    if (!ok) return;
    const map = {};
    list.forEach(function (x) { const rec = S.saveSubject({ name: x.name, credits: x.credits, semester: x.semester, level: x.level }); if (rec) map[x.id] = rec.id; });
    S.updateSettings({ enrolPlanActive: planId, enrolPlan: S.settings().enrolPlan.map(function (x) { return map[x.id] ? Object.assign({}, x, { subjectId: map[x.id] }) : x; }) });
    ui.toast(U.plural(list.length, 'asignatura creada', 'asignaturas creadas'), { type: 'success' });
  }

  /* ── 2. Simulador de la media final ───────────────────────── */

  function finalCard(t) {
    if (!t.total) {
      return ui.card({ title: '¿Con qué media acabarías?', icon: 'chart', body: el('div', { class: 'stack stack--tight' }, [
        el('p', { class: 'small muted', text: 'Pon los créditos de tu carrera en «Tus estudios» y verás con qué media acabarías según lo que saques en lo que te queda.' }),
        el('div', null, ui.button('Tus estudios', { size: 'sm', icon: 'cap', onClick: function () { UOS.feature.transcript.openDegree(); } }))
      ]) });
    }
    let w = 0, s = 0;
    S.records().forEach(function (r) { if (!r.recognized && r.grade != null && r.credits) { w += r.credits; s += r.credits * r.grade; } });
    const left = Math.max(0, t.total - t.credits);
    if (!left) return null;
    const finalOf = function (x) { return (s + x * left) / (w + left); };
    let val = 7;
    const big = el('strong', { class: 'fsim__big' });
    const lab = el('span', { class: 'fsim__label' });
    const range = el('input', { type: 'range', min: 5, max: 10, step: 0.1, value: String(val), class: 'fsim__range', 'aria-label': 'Media en lo que te queda' });
    const paint = function () {
      lab.textContent = 'Si sacas de media un ' + U.fmtNum(val, 1) + ' en los ' + f1(left) + ' ECTS que te quedan';
      big.textContent = f2(finalOf(val));
    };
    range.addEventListener('input', function () { val = Number(range.value); paint(); });
    paint();
    const steps = [5, 6, 7, 8, 9, 10];
    return ui.card({ title: '¿Con qué media acabarías?', icon: 'chart', body: el('div', { class: 'stack stack--tight fsim' }, [
      lab, el('div', { class: 'fsim__row' }, [range, el('span', { class: 'fsim__out' }, [el('span', { class: 'small muted', text: 'acabarías con' }), big])]),
      el('p', { class: 'rows__label', text: 'Según tu media en lo que queda' }),
      el('div', { class: 'fsim__steps' }, steps.map(function (x) {
        return el('span', { class: 'fsim__step', title: 'Con un ' + x + ' de media en lo que te queda' }, [el('span', { class: 'muted', text: x + ' →' }), el('strong', { text: f2(finalOf(x)) })]);
      })),
      el('p', { class: 'small muted', text: 'Con la media ponderada por créditos y suponiendo que todo lo que te queda tendrá nota (las reconocidas sin nota no cuentan).' + (w ? '' : ' Aún no tienes notas con créditos.') })
    ]) });
  }
  /* ── 6. Notas de corte y requisitos ───────────────────────── */

  function openRequirement(id) {
    const list = S.settings().requirements;
    const r = id ? list.find(function (x) { return x.id === id; }) : null;
    const form = ui.form([
      { name: 'name', label: 'Para qué', required: true, maxlength: 120, autofocus: true, placeholder: 'Ej. Beca de colaboración · Máster en IA · Erasmus' },
      { name: 'minAvg', label: 'Media mínima', type: 'number', min: 0, max: 10, step: 0.01, width: 'half', inputmode: 'decimal' },
      { name: 'minCredits', label: 'Créditos aprobados mínimos', type: 'number', min: 0, max: 600, step: 0.5, width: 'half', inputmode: 'decimal' },
      { name: 'deadline', label: 'Plazo para pedirlo', type: 'date', width: 'half' },
      { name: 'note', label: 'Notas', type: 'textarea', rows: 2, maxlength: 400, placeholder: 'Dónde se pide, qué media cuenta (la del certificado, la de la beca…)' }
    ], r || {}, { onSubmit: function () { if (save()) m.close(true); } });
    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      const cur = S.settings().requirements;
      const rec = Object.assign({ id: r ? r.id : U.uid() }, v);
      S.updateSettings({ requirements: r ? cur.map(function (x) { return x.id === r.id ? rec : x; }) : cur.concat([rec]) });
      return true;
    }
    const m = ui.modal({
      title: r ? 'Editar requisito' : 'Nota de corte o requisito', size: 'sm', body: form.node,
      actions: [
        r ? { label: 'Eliminar', kind: 'danger-ghost', icon: 'trash', onClick: function () {
          S.updateSettings({ requirements: S.settings().requirements.filter(function (x) { return x.id !== r.id; }) });
          ui.toast('Requisito eliminado', { action: { label: 'Deshacer', onClick: function () { S.updateSettings({ requirements: S.settings().requirements.concat([r]) }); } } });
        } } : null,
        { spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  function requirementsCard(t) {
    const list = S.settings().requirements;
    const addBtn = ui.iconButton('plus', 'Añadir nota de corte o requisito', function () { openRequirement(); }, { size: 'sm' });
    if (!list.length) {
      return ui.card({ title: 'Notas de corte y requisitos', icon: 'target', action: addBtn, body: el('div', { class: 'stack stack--tight' }, [
        el('p', { class: 'small muted', text: 'Apunta la media o los créditos que piden para una beca, un máster o un Erasmus, y verás si llegas.' }),
        el('div', null, ui.button('Añadir', { size: 'sm', icon: 'plus', onClick: function () { openRequirement(); } }))
      ]) });
    }
    return ui.card({ title: 'Notas de corte y requisitos', icon: 'target', action: addBtn, flush: true, body: el('div', { class: 'reqs' }, list.map(function (r) {
      const checks = [];
      if (r.minAvg != null) checks.push(t.avg == null ? { ok: null, text: 'Media ' + f2(r.minAvg) + ': aún no tienes media' }
        : t.avg >= r.minAvg - 1e-9 ? { ok: true, text: 'Media ' + f2(r.minAvg) + ': llegas (' + f2(t.avg) + ')' }
        : { ok: false, text: 'Media ' + f2(r.minAvg) + ': te faltan ' + f2(r.minAvg - t.avg) + ' (tienes ' + f2(t.avg) + ')' });
      if (r.minCredits != null) checks.push(t.credits >= r.minCredits - 1e-9 ? { ok: true, text: f1(r.minCredits) + ' ECTS: llegas (' + f1(t.credits) + ')' }
        : { ok: false, text: f1(r.minCredits) + ' ECTS: te faltan ' + f1(r.minCredits - t.credits) });
      const all = checks.length && checks.every(function (c) { return c.ok; });
      const any = checks.some(function (c) { return c.ok === false; });
      return el('button', { type: 'button', class: 'req', 'data-focus-key': 'req-' + r.id, on: { click: function () { openRequirement(r.id); } } }, [
        el('span', { class: 'req__head' }, [el('strong', { text: r.name }),
          checks.length ? ui.badge(all ? 'Llegas' : any ? 'No llegas' : 'Sin datos', all ? 'success' : any ? 'danger' : 'neutral') : ui.badge('Sin mínimos', 'neutral')]),
        checks.map(function (c) { return el('span', { class: 'req__line small' + (c.ok === false ? ' is-off' : ''), text: c.text }); }),
        r.deadline ? el('span', { class: 'req__line small muted', text: 'Plazo: ' + U.fmtDate(r.deadline) + ' (' + U.relDay(r.deadline).toLowerCase() + ')' }) : null
      ]);
    }).concat([el('p', { class: 'small muted reqs__note', text: 'Con la media ponderada de la app. Cada convocatoria puede calcularla a su manera: para pedirlo, vale la de tu certificado.' })])) });
  }

  /* ── 4. Carga de cada cuatrimestre ────────────────────────── */

  function semesterGroups(list) {
    return [['1C', '1.er cuatrimestre'], ['2C', '2.º cuatrimestre'], ['anual', 'Anuales']].map(function (p) {
      return { id: p[0], name: p[1], subjects: list.filter(function (s) { return s.semester === p[0]; }) };
    }).filter(function (g) { return g.subjects.length; });
  }

  /** Horas de clase a la semana: minutos de las clases con hora ÷ semanas en las que hay clase. */
  function classHours(ids) {
    let min = 0;
    const weeks = new Set();
    S.events().forEach(function (e) {
      if (e.kind !== 'class' || !ids.has(e.subjectId) || !e.time || !e.endTime) return;
      const a = Number(e.time.slice(0, 2)) * 60 + Number(e.time.slice(3)), b = Number(e.endTime.slice(0, 2)) * 60 + Number(e.endTime.slice(3));
      min += b - a;
      weeks.add(U.weekStart(e.date));
    });
    return weeks.size ? min / weeks.size / 60 : null;
  }

  function loadCard() {
    const groups = semesterGroups(S.subjects({ archived: false }));
    if (!groups.length) return null;
    const rows = groups.map(function (g) {
      const ids = new Set(g.subjects.map(function (s) { return s.id; }));
      const study = S.sessions().reduce(function (n, x) { return n + (ids.has(x.subjectId) ? x.minutes : 0); }, 0);
      const exams = S.assessments().filter(function (a) { return ids.has(a.subjectId) && C.isExam(a); });
      const ch = classHours(ids);
      return el('tr', null, [
        el('th', { scope: 'row', text: g.name }),
        el('td', { text: String(g.subjects.length) }),
        el('td', { text: f1(sumCredits(g.subjects)) }),
        el('td', { text: ch != null ? f1(ch) + ' h' : '—', title: ch != null ? 'De media en las semanas con clase del calendario' : 'Sin clases con hora en el calendario' }),
        el('td', { text: U.fmtMinutes(study) || '0 min' }),
        el('td', { text: exams.length + (exams.length ? ' (' + exams.filter(function (a) { return a.status === 'done'; }).length + ' hechos)' : '') })
      ]);
    });
    return ui.card({ title: 'Carga de cada cuatrimestre', icon: 'layers', body: el('div', { class: 'stack stack--tight' }, [
      el('div', { class: 'table-wrap' }, el('table', { class: 'table load-table' }, [
        el('thead', null, el('tr', null, ['', 'Asign.', 'ECTS', 'Clase/sem.', 'Estudiado', 'Exámenes'].map(function (h) { return el('th', { scope: 'col', text: h }); }))),
        el('tbody', null, rows)
      ])),
      el('p', { class: 'small muted', text: 'Asignaturas activas, por su periodo. Las horas de clase salen del calendario (clases con hora de inicio y fin); lo estudiado, de tus sesiones.' })
    ]) });
  }

  /* ── 10. Resumen de un cuatrimestre ───────────────────────── */

  /** Fechas aproximadas: 1.er cuatrimestre de septiembre a enero; 2.º de febrero a julio. */
  function semRange(year, sem) {
    const y0 = Number(year.slice(0, 4));
    return sem === '1C' ? [y0 + '-09-01', (y0 + 1) + '-01-31'] : [(y0 + 1) + '-02-01', (y0 + 1) + '-07-31'];
  }
  function prevSem(year, sem) {
    if (sem === '2C') return { year: year, sem: '1C' };
    const y0 = Number(year.slice(0, 4)) - 1;
    return { year: y0 + '-' + String(y0 + 1).slice(2), sem: '2C' };
  }
  function semStats(year, sem) {
    const recs = S.records().filter(function (r) { return r.year === year && (r.semester === sem || (sem === '2C' && r.semester === 'anual')); });
    const range = semRange(year, sem);
    const min = S.sessions().reduce(function (n, x) { return n + (x.date >= range[0] && x.date <= range[1] ? x.minutes : 0); }, 0);
    const exams = S.assessments().filter(function (a) { return C.isExam(a) && a.date >= range[0] && a.date <= range[1]; });
    return { recs: recs, count: recs.length, credits: sumCredits(recs), avg: wAvg(recs), minutes: min, exams: exams.length };
  }

  function openSemesterSummary() {
    const years = Array.from(new Set(S.records().map(function (r) { return r.year; }).concat([UOS.feature.course.currentYear()]).filter(Boolean))).sort().reverse();
    const state = { year: years[0], sem: U.todayKey().slice(5, 7) >= '02' && U.todayKey().slice(5, 7) <= '08' ? '1C' : '2C' };
    if (state.sem === '2C' && U.todayKey().slice(5, 7) >= '09') state.year = years[1] || years[0];
    const out = el('div', { class: 'stack' });
    const yearSel = el('select', { class: 'input select', 'aria-label': 'Curso' }, years.map(function (y) { return el('option', { value: y, text: y }); }));
    yearSel.value = state.year;
    const semSel = el('select', { class: 'input select', 'aria-label': 'Cuatrimestre' }, [el('option', { value: '1C', text: '1.er cuatrimestre' }), el('option', { value: '2C', text: '2.º cuatrimestre' })]);
    semSel.value = state.sem;
    function paint() {
      U.clear(out);
      const a = semStats(yearSel.value, semSel.value);
      const p = prevSem(yearSel.value, semSel.value);
      const b = semStats(p.year, p.sem);
      const delta = function (x, y, fmt, unit) {
        if (x == null || y == null) return '';
        const d = x - y;
        if (Math.abs(d) < 0.005) return 'igual';
        return (d > 0 ? '+' : '−') + fmt(Math.abs(d)) + (unit || '');
      };
      const row = function (label, va, vb, d) {
        return el('tr', null, [el('th', { scope: 'row', text: label }), el('td', { text: va }), el('td', { class: 'muted', text: vb }), el('td', { class: 'small', text: d })]);
      };
      out.appendChild(el('table', { class: 'table sem-table' }, [
        el('thead', null, el('tr', null, [el('th', { text: '' }), el('th', { text: semSel.value === '1C' ? '1.er cuatr. ' + yearSel.value : '2.º cuatr. ' + yearSel.value }),
          el('th', { text: (p.sem === '1C' ? '1.er cuatr. ' : '2.º cuatr. ') + p.year }), el('th', { text: 'Cambio' })])),
        el('tbody', null, [
          row('Aprobadas', String(a.count), String(b.count), delta(a.count, b.count, String)),
          row('Créditos aprobados', f1(a.credits), f1(b.credits), delta(a.credits, b.credits, f1, ' ECTS')),
          row('Media', a.avg != null ? f2(a.avg) : '—', b.avg != null ? f2(b.avg) : '—', delta(a.avg, b.avg, f2)),
          row('Horas de estudio', U.fmtMinutes(a.minutes) || '0 min', U.fmtMinutes(b.minutes) || '0 min', delta(a.minutes / 60, b.minutes / 60, f1, ' h')),
          row('Exámenes', String(a.exams), String(b.exams), delta(a.exams, b.exams, String))
        ])
      ]));
      if (a.recs.length) {
        out.appendChild(el('div', { class: 'stack stack--tight' }, [el('p', { class: 'rows__label', text: 'Aprobadas' })].concat(a.recs.map(function (r) {
          return el('p', { class: 'small', text: r.name + ' · ' + (r.grade != null ? f2(r.grade) : 'reconocida') + (r.credits ? ' · ' + f1(r.credits) + ' ECTS' : '') });
        }))));
      }
      out.appendChild(el('p', { class: 'small muted', text: 'Aprobadas: las del expediente con ese curso y cuatrimestre (las anuales cuentan en el 2.º). Horas y exámenes: por fechas aproximadas (1.er cuatrimestre de septiembre a enero; 2.º de febrero a julio).' }));
    }
    yearSel.addEventListener('change', paint);
    semSel.addEventListener('change', paint);
    paint();
    ui.modal({ title: 'Resumen del cuatrimestre', size: 'md', body: el('div', { class: 'stack' }, [el('div', { class: 'sem-pick' }, [yearSel, semSel]), out]),
      actions: [{ spacer: true }, { label: 'Cerrar', kind: 'primary', primary: true }] });
  }

  /* ── 5. Fechas de examen en bloque ────────────────────────── */

  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const pad = function (n) { return (n < 10 ? '0' : '') + n; };

  /** Fecha de una línea: 15/01/2027, 15-1-27, 15/01 (la próxima), «15 de enero (de 2027)». */
  function readDate(line) {
    const today = U.todayKey();
    const guessYear = function (d, m) {
      const y = Number(today.slice(0, 4));
      const k = y + '-' + pad(m) + '-' + pad(d);
      return k < U.addDays(today, -60) ? y + 1 : y;
    };
    let m = /\b(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\b/.exec(line);
    if (m) {
      const d = Number(m[1]), mo = Number(m[2]);
      let y = m[3] ? Number(m[3]) : guessYear(d, mo);
      if (y < 100) y += 2000;
      const k = y + '-' + pad(mo) + '-' + pad(d);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && U.isKey(k)) return { key: k, match: m[0] };
    }
    const n = U.norm(line);
    m = new RegExp('\\b(\\d{1,2})\\s+de\\s+(' + MONTHS.join('|') + ')(?:\\s+(?:de\\s+)?(\\d{4}))?').exec(n);
    if (m) {
      const d = Number(m[1]), mo = MONTHS.indexOf(m[2]) + 1;
      const y = m[3] ? Number(m[3]) : guessYear(d, mo);
      const k = y + '-' + pad(mo) + '-' + pad(d);
      if (U.isKey(k)) return { key: k, match: m[0] };
    }
    return null;
  }

  function parseExams(text, subjects) {
    return text.split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 80).map(function (line) {
      const d = readDate(line);
      if (!d) return null;
      const t = /\b([01]?\d|2[0-3])[:.h]([0-5]\d)\b/.exec(line.replace(d.match, ' '));
      const place = /\b(aula|sala|lab(?:oratorio)?|edificio|pabell[oó]n)\s*[\w.\-]+/i.exec(line);
      const n = U.norm(line);
      const kind = /extraordinari/.test(n) ? ' (extraordinaria)' : /ordinari/.test(n) ? ' (ordinaria)' : '';
      const title = (/parcial/.test(n) ? 'Parcial' : /final/.test(n) ? 'Examen final' : 'Examen') + kind;
      const s = UOS.feature.timetable.matchSubject(line, subjects);
      return { src: line, date: d.key, time: t ? pad(Number(t[1])) + ':' + t[2] : '', place: place ? place[0] : '', title: title, subjectId: s ? s.id : '' };
    }).filter(Boolean);
  }

  function openExamPaste() {
    const subjects = S.subjects({ archived: false });
    if (!subjects.length) { ui.toast('Primero crea tus asignaturas.'); return; }
    let rows = [];
    const area = el('textarea', { class: 'input', rows: 6, placeholder: 'Pega el calendario de exámenes de tu facultad. Por ejemplo:\nCálculo II 15/01/2027 9:00 Aula 2.4\nFísica — 22 de enero, 16:00\nÁlgebra (extraordinaria) 20/06/2027', 'aria-label': 'Calendario de exámenes' });
    const list = el('div', { class: 'tt-list' });
    const info = el('p', { class: 'small muted' });
    function paint() {
      U.clear(list);
      info.textContent = rows.length ? 'Revisa cada examen: asignatura, fecha y hora. Los que ya tenías (misma asignatura y día) no se repiten.' : '';
      rows.forEach(function (r, i) {
        const sub = el('select', { class: 'input select', 'aria-label': 'Asignatura' }, [el('option', { value: '', text: '¿Qué asignatura?' })]
          .concat(subjects.map(function (s) { return el('option', { value: s.id, text: s.name }); })));
        sub.value = r.subjectId;
        sub.addEventListener('change', function () { r.subjectId = sub.value; });
        const date = el('input', { class: 'input', type: 'date', value: r.date, 'aria-label': 'Fecha' });
        date.addEventListener('change', function () { r.date = date.value; });
        const time = el('input', { class: 'input', type: 'time', value: r.time, 'aria-label': 'Hora' });
        time.addEventListener('change', function () { r.time = time.value; });
        const title = el('input', { class: 'input', value: r.title, maxlength: 200, 'aria-label': 'Título' });
        title.addEventListener('change', function () { r.title = title.value; });
        list.appendChild(el('div', { class: 'xrow' }, [sub, date, time, title,
          ui.iconButton('trash', 'Quitar', function () { rows.splice(i, 1); paint(); }, { size: 'sm' }),
          el('p', { class: 'tt-row__src', text: 'Pegado: ' + r.src })]));
      });
    }
    const read = ui.button('Leer las fechas', { icon: 'list', onClick: function () {
      rows = parseExams(area.value, subjects);
      if (!rows.length) ui.toast('No he encontrado fechas. Pon cada examen en una línea con su fecha (15/01/2027 o «15 de enero»).');
      paint();
    } });
    function save() {
      const ok = rows.filter(function (r) { return r.subjectId && U.isKey(r.date); });
      if (!ok.length) { ui.toast('Ningún examen tiene asignatura y fecha.'); return false; }
      const made = [];
      let dup = 0;
      ok.forEach(function (r) {
        if (S.assessments(r.subjectId).some(function (a) { return a.date === r.date && C.isExam(a); })) { dup++; return; }
        const a = S.saveAssessment({ subjectId: r.subjectId, type: 'exam', title: r.title, date: r.date, time: U.isTime(r.time) ? r.time : '', place: r.place });
        if (a) made.push(a.id);
      });
      ui.toast(U.plural(made.length, 'examen añadido', 'exámenes añadidos') + (dup ? ' · ' + U.plural(dup, 'ya estaba', 'ya estaban') : '') +
        (rows.length - ok.length ? ' · ' + (rows.length - ok.length) + ' sin asignatura o fecha' : ''), {
        type: 'success', action: made.length ? { label: 'Deshacer', onClick: function () { S.deleteMany('assessments', made); } } : null
      });
      return true;
    }
    ui.modal({ title: 'Pegar fechas de examen', size: 'lg', body: el('div', { class: 'stack' }, [area, el('div', { class: 'tt-actions' }, [read]), info, list]),
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Añadir los exámenes', kind: 'primary', primary: true, onClick: save }] });
  }

  /* ── 8. Mapa de la carrera ────────────────────────────────── */

  function careerMap() {
    const items = [];
    S.records().forEach(function (r) {
      items.push({ level: r.level, name: r.name, credits: r.credits, state: 'done', text: r.recognized ? 'Reconocida' : f2(r.grade), honors: r.honors });
    });
    S.subjects().forEach(function (s) {
      if (S.recordOf(s.id)) return;
      if (s.archived) return;
      items.push({ level: s.level, name: s.name, credits: s.credits, state: s.attempts.length ? 'carried' : 'now',
        text: s.attempts.length ? (s.attempts.length + 1) + '.ª matrícula' : 'En curso', href: '#/asignaturas/' + encodeURIComponent(s.id) });
    });
    planItems(activePlan()).forEach(function (x) {
      if (x.subjectId && S.subject(x.subjectId)) return;
      items.push({ level: x.level, name: x.name, credits: x.credits, state: 'plan', text: 'En ' + planName(activePlan()) });
    });
    if (!items.length) return null;
    const levels = Array.from(new Set(items.map(function (x) { return x.level; }))).sort(function (a, b) { return (a || '9').localeCompare(b || '9'); });
    const per = S.settings().creditsPerLevel || 60;
    const STATES = [['done', 'Aprobada'], ['now', 'En curso'], ['carried', 'Arrastrada'], ['plan', 'Planificada']];
    return el('section', { class: 'card cmap-card' }, [
      el('div', { class: 'cmap__legend' }, STATES.map(function (s) { return el('span', { class: 'cmap__key cmap__key--' + s[0] }, [el('i'), el('span', { text: s[1] })]); })),
      el('div', { class: 'cmap', style: { '--cols': String(levels.length) } }, levels.map(function (lv) {
        const list = items.filter(function (x) { return x.level === lv; });
        const done = sumCredits(list.filter(function (x) { return x.state === 'done'; }));
        return el('div', { class: 'cmap__col', 'data-level': lv || '0' }, [
          el('div', { class: 'cmap__head' }, [el('strong', { text: lv ? U.nameOf(U.LEVELS, lv) : 'Sin curso' }),
            el('span', { class: 'small muted', text: lv ? f1(done) + ' de ' + f1(per) + ' ECTS' : f1(done) + ' ECTS aprobados' })]),
          el('div', { class: 'cmap__items' }, list.map(function (x) {
            return el(x.href ? 'a' : 'div', { class: 'cmap__item cmap__item--' + x.state, href: x.href || null, title: x.name + ' · ' + x.text }, [
              el('span', { class: 'cmap__name', text: x.name }),
              el('span', { class: 'cmap__meta' }, [el('span', { text: x.text + (x.honors ? ' · MH' : '') }), x.credits != null ? el('span', { text: f1(x.credits) + ' ECTS' }) : null])
            ]);
          }))
        ]);
      }))
    ]);
  }

  UOS.feature.career = { openPlanner, finalCard, planTotals, requirementsCard, loadCard, openSemesterSummary, openExamPaste, parseExams, careerMap, semStats };
})();
