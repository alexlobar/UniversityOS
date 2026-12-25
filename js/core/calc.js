/* University OS — indicadores derivados. Funciones puras sobre el store.
   Regla de oro: solo se calcula con lo que el usuario ha registrado. Ningún
   indicador se inventa; si no hay datos, se devuelve null y la vista lo dice. */
UOS.calc = (function () {
  'use strict';

  const U = UOS.utils;
  const S = UOS.store;

  const DONE = { studied: true, reviewed: true };

  function isExam(a) { return (U.byId(U.ASSESSMENT_TYPES, a.type) || {}).group === 'exam'; }

  /* Filtro de la vista (Ajustes de este dispositivo): periodo y curso de la carrera.
     «1.er cuatrimestre» incluye también las anuales. Sin filtro, todo cuenta. */
  /** La pantalla de ahora (para el filtro de cada pantalla). */
  function screenKey() {
    const cur = UOS.router && UOS.router.current && UOS.router.current();
    const v = cur && UOS.views && UOS.views[cur.view];
    const k = v && v.nav;
    return U.SCOPE_SCREENS.indexOf(k) > -1 ? k : null;
  }
  const NO_SCOPE = { semester: '', level: '' };
  function scope() {
    const st = S.settings();
    if (st.scopeMode !== 'screen') return st.scope || NO_SCOPE;
    const k = screenKey();
    return (k && st.scopes[k]) || NO_SCOPE;
  }
  /** Cambia el filtro: el común o el de la pantalla de ahora. */
  function setScope(patch) {
    const st = S.settings();
    if (st.scopeMode !== 'screen') { S.updateSettings({ scope: Object.assign({}, st.scope, patch) }); return; }
    const k = screenKey();
    if (!k) return;
    const all = Object.assign({}, st.scopes);
    all[k] = Object.assign({}, all[k] || NO_SCOPE, patch);
    S.updateSettings({ scopes: all });
  }
  /** Una asignatura activa (no del expediente) de un curso anterior al del filtro. */
  function isBehind(x, level) {
    return x.archived === false && !!x.level && !!level && Number(x.level) < Number(level);
  }
  function scopeOn() { const f = scope(); return !!(f.semester || f.level); }
  function inScope(x) {
    const f = scope();
    // Asignatura activa de un curso anterior (la llevas pendiente): sale también en los cursos siguientes.
    if (f.level && x.level !== f.level && !(isBehind(x, f.level))) return false;
    if (f.semester) {
      if (f.semester === 'anual') return x.semester === 'anual';
      if (x.semester !== f.semester && x.semester !== 'anual') return false;
    }
    return true;
  }
  /** Las asignaturas activas que se ven con el filtro puesto. */
  function scopedSubjects() { return S.subjects({ archived: false }).filter(inScope); }

  function activeSubjectIds() {
    return new Set(scopedSubjects().map(function (s) { return s.id; }));
  }

  /** Recuento de temas por estado. pct es null si no hay temas (no 0 %: no hay dato). */
  function unitCounts(list) {
    const c = { total: list.length, pending: 0, studying: 0, studied: 0, reviewed: 0, done: 0, pct: null };
    list.forEach(function (u) { c[u.status]++; if (DONE[u.status]) c.done++; });
    if (c.total) c.pct = c.done / c.total;
    return c;
  }
  /** Los temas que cuentan: todos menos los del curso pasado que ya no valen. */
  function liveUnits(sid) {
    const s = S.subject(sid);
    return S.units(sid).filter(function (u) { return !s || s.reuse[u.id] !== 'old'; });
  }
  function subjectProgress(sid) { return unitCounts(liveUnits(sid)); }

  /** Temas que entran en una evaluación: los marcados o, si no se marcó ninguno, todo el temario. */
  function assessmentUnits(a) {
    const all = liveUnits(a.subjectId);
    if (!a.unitIds.length) return { units: all, whole: true };
    const set = new Set(a.unitIds);
    return { units: all.filter(function (u) { return set.has(u.id); }), whole: false };
  }
  function coverage(a) {
    const r = assessmentUnits(a);
    const c = unitCounts(r.units);
    c.whole = r.whole;
    return c;
  }

  /** Evaluaciones pendientes con fecha desde hoy hasta dentro de `days` días (de asignaturas activas). */
  function upcoming(opts) {
    const o = opts || {};
    const today = U.todayKey();
    const limit = o.days != null ? U.addDays(today, o.days) : null;
    const active = activeSubjectIds();
    return S.assessments(o.subjectId).filter(function (a) {
      if (a.status !== 'pending' || !a.date || a.date < today) return false;
      if (limit && a.date > limit) return false;
      if (!o.subjectId && !active.has(a.subjectId)) return false;
      if (o.group && (isExam(a) ? 'exam' : 'task') !== o.group) return false;
      return true;
    });
  }

  /** Pendientes cuya fecha ya pasó: o se hicieron y no se marcaron, o se pasaron. */
  function overdue(opts) {
    const o = opts || {};
    const today = U.todayKey();
    const active = activeSubjectIds();
    return S.assessments(o.subjectId).filter(function (a) {
      if (a.status !== 'pending' || !a.date || a.date >= today) return false;
      if (!o.subjectId && !active.has(a.subjectId)) return false;
      if (o.group && (isExam(a) ? 'exam' : 'task') !== o.group) return false;
      return true;
    });
  }

  function nextAssessment(sid) { return upcoming({ subjectId: sid })[0] || null; }

  /**
   * Qué estudiar ahora: temas sin estudiar que entran en el examen pendiente
   * más cercano, en el orden del temario. Cada uno lleva su motivo.
   * Después, si queda hueco, temas pendientes sin examen próximo.
   */
  function studyQueue(limit) {
    const max = limit || 6;
    const out = [];
    const seen = new Set();
    upcoming({ group: 'exam' }).forEach(function (a) {
      assessmentUnits(a).units.forEach(function (u) {
        if (DONE[u.status] || seen.has(u.id)) return;
        seen.add(u.id);
        out.push({ unit: u, assessment: a });
      });
    });
    if (out.length < max) {
      scopedSubjects().forEach(function (s) {
        liveUnits(s.id).forEach(function (u) {
          if (DONE[u.status] || seen.has(u.id)) return;
          seen.add(u.id);
          out.push({ unit: u, assessment: null });
        });
      });
      // Sin examen: primero lo que ya está en curso.
      const head = out.filter(function (x) { return x.assessment; });
      const tail = out.filter(function (x) { return !x.assessment; })
        .sort(function (x, y) { return (y.unit.status === 'studying') - (x.unit.status === 'studying'); });
      return head.concat(tail).slice(0, max);
    }
    return out.slice(0, max);
  }

  /**
   * Notas registradas de una asignatura (o de todas). Normaliza a 10.
   * Media ponderada solo si TODAS las calificadas tienen peso; si no, media simple.
   * weightCovered: % del peso total ya calificado (si hay pesos).
   */
  function grades(sid) {
    const items = S.assessments(sid).filter(function (a) { return a.status === 'done' && a.grade != null; });
    if (!items.length) return null;
    const norm = items.map(function (a) { return { a: a, g: a.grade / a.maxGrade * 10 }; });
    const weighted = norm.every(function (x) { return x.a.weight != null && x.a.weight > 0; });
    let avg;
    let weightCovered = null;
    if (weighted) {
      const w = norm.reduce(function (n, x) { return n + x.a.weight; }, 0);
      avg = norm.reduce(function (n, x) { return n + x.g * x.a.weight; }, 0) / w;
      weightCovered = w;
    } else {
      avg = norm.reduce(function (n, x) { return n + x.g; }, 0) / norm.length;
    }
    return { count: items.length, avg: avg, weighted: weighted, weightCovered: weightCovered, items: norm };
  }

  /* ── Notas con el sistema de evaluación de la guía ─────────────
     Solo cuenta lo calificado: lo pendiente no tiene nota hasta que el usuario
     la supone en la calculadora. Notas sobre 10 y pesos en %. Dentro de un
     bloque, sus evaluaciones cuentan lo mismo salvo que TODAS tengan peso propio
     (entonces el peso del bloque se reparte en esa proporción). */
  const PASS = 5;
  const EPS = 1e-9;
  const r2 = function (n) { return Math.round(n * 100) / 100; };

  /** Un bloque con sus evaluaciones. Con la media puesta a mano (fixed), sus evaluaciones no cuentan. */
  function block(c, linked) {
      const w = c.weight || 0;
      const manual = !!c.fixed && c.grade != null;
      const graded = linked.filter(function (a) { return a.status === 'done' && a.grade != null; });
      const own = linked.length > 1 && linked.every(function (a) { return a.weight != null && a.weight > 0; });
      const tot = own ? linked.reduce(function (n, a) { return n + a.weight; }, 0) : linked.length;
      let gradedW = 0, sum = 0;
      if (linked.length && !manual) {
        graded.forEach(function (a) {
          const pw = w * (own ? a.weight : 1) / tot;
          gradedW += pw;
          sum += pw * (a.grade / a.maxGrade * 10);
        });
      } else if (c.grade != null) {
        gradedW = w;
        sum = w * c.grade;
      }
      return {
        id: c.id, name: c.name, weight: w, minGrade: c.minGrade, direct: manual || !linked.length, directGrade: c.grade, fixed: manual, kept: !!c.kept,
        linked: linked, graded: graded.length, ownWeights: own,
        gradedW: gradedW, sum: sum, pendingW: Math.max(0, w - gradedW),
        grade: gradedW > EPS ? sum / gradedW : (w === 0 && c.grade != null ? c.grade : null)
      };
  }

  /** La nota de la asignatura a partir de sus bloques (los de block). */
  function combine(comps) {
    const weightSum = comps.reduce(function (n, c) { return n + c.weight; }, 0);
    const gradedW = comps.reduce(function (n, c) { return n + c.gradedW; }, 0);
    const sum = comps.reduce(function (n, c) { return n + c.sum; }, 0);
    const res = {
      comps: comps, weightSum: weightSum, valid: Math.abs(weightSum - 100) < 0.01,
      gradedW: gradedW, points: sum / 100, current: gradedW > EPS ? sum / gradedW : null, sum: sum,
      pending: comps.filter(function (c) { return c.pendingW > EPS; }),
      fails: comps.filter(function (c) { return c.pendingW <= EPS && c.minGrade != null && c.grade != null && c.grade < c.minGrade - EPS; })
    };
    if (res.valid && !res.pending.length) {
      res.final = sum / 100;
      res.passed = r2(res.final) >= PASS && !res.fails.length;
    }
    return res;
  }

  function evaluation(sid) {
    const s = S.subject(sid);
    if (!s || !s.evaluation.length) return null;
    const list = S.assessments(sid);
    return Object.assign(combine(s.evaluation.map(function (c) {
      return block(c, list.filter(function (a) { return a.componentId === c.id; }));
    })), {
      loose: list.filter(function (a) { return !a.componentId; }),
      notes: s.evaluationNotes,
      target: s.targetGrade                 // la nota que quieres (null = sin objetivo)
    });
  }

  /**
   * Media de trabajos, asistencia y examen de una asignatura: { work, attendance, exam },
   * cada una { grade, comps } (grade null si no hay nota). Con sistema de evaluación, la de
   * sus bloques de ese tipo, ponderada por lo calificado; sin él, la de sus evaluaciones.
   */
  function kindGrades(sid) {
    const ev = evaluation(sid);
    const g = ev ? null : grades(sid);
    const out = {};
    U.GRADE_KINDS.forEach(function (k) {
      if (ev) {
        const comps = ev.comps.filter(function (c) { return U.gradeKind(c.name) === k.id; });
        const w = comps.reduce(function (n, c) { return n + c.gradedW; }, 0);
        const own = comps.filter(function (c) { return c.grade != null; });
        out[k.id] = { comps: comps, grade: w > EPS ? comps.reduce(function (n, c) { return n + c.sum; }, 0) / w
          : own.length ? own.reduce(function (n, c) { return n + c.grade; }, 0) / own.length : null };
        return;
      }
      const items = !g || k.id === 'attendance' ? [] : g.items.filter(function (x) { return isExam(x.a) === (k.id === 'exam'); });
      const byW = items.length > 0 && items.every(function (x) { return x.a.weight > 0; });
      const tot = items.reduce(function (n, x) { return n + (byW ? x.a.weight : 1); }, 0);
      out[k.id] = { comps: [], grade: tot ? items.reduce(function (n, x) { return n + x.g * (byW ? x.a.weight : 1); }, 0) / tot : null };
    });
    return out;
  }

  /** Nota que tendría el bloque si lo que le queda sacara h. */
  function compGradeWith(c, h) { return c.weight > 0 ? (c.sum + c.pendingW * h) / c.weight : h; }

  /**
   * Calculadora. sim: { idDeBloque: nota supuesta (0-10) para lo que le queda }.
   * - Todos los bloques pendientes con nota supuesta → { mode: 'final', final, passed, fails }.
   * - Exactamente uno en blanco → { mode: 'need', comp, needs: [{ target, need, atMin, possible }] }:
   *   la nota que necesita para 5, 7 y 9, nunca por debajo de su mínimo.
   * - Más de uno en blanco → { mode: 'blanks', blanks }.
   */
  function simulate(ev, sim) {
    if (!ev || !ev.valid || !ev.pending.length) return null;
    sim = sim || {};
    let sum = ev.sum;
    const blanks = [];
    const fails = ev.fails.slice();
    ev.pending.forEach(function (c) {
      const h = sim[c.id];
      if (h == null || !isFinite(h)) { blanks.push(c); return; }
      sum += c.pendingW * h;
      if (c.minGrade != null && compGradeWith(c, h) < c.minGrade - EPS) fails.push(c);
    });
    if (!blanks.length) {
      const final = sum / 100;
      return { mode: 'final', final: final, fails: fails, passed: r2(final) >= PASS && !fails.length };
    }
    if (blanks.length > 1) return { mode: 'blanks', blanks: blanks, fails: fails };
    const x = blanks[0];
    const minNeed = x.minGrade != null && x.weight > 0 ? Math.max(0, (x.minGrade * x.weight - x.sum) / x.pendingW) : 0;
    const targets = [5, 7, 9];
    if (ev.target != null && targets.indexOf(ev.target) < 0) targets.push(ev.target);
    targets.sort(function (a, b) { return a - b; });
    const needs = targets.map(function (t) {
      const raw = (t * 100 - sum) / x.pendingW;
      const need = Math.max(raw, minNeed, 0);
      return { target: t, need: Math.ceil(need * 100 - EPS) / 100, atMin: minNeed > 0 && minNeed >= raw, possible: need <= 10 + EPS };
    });
    return { mode: 'need', comp: x, needs: needs, minNeed: minNeed, fails: fails };
  }

  /** Nota que hace falta en lo que repites (la misma en todos los bloques repetidos) para llegar a target. */
  function extraNeed(ev, keep, target) {
    let K = 0, W = 0, floor = 0;
    const kept = [], redo = [], broken = [];
    ev.comps.forEach(function (c) {
      if (keep.has(c.id) && c.grade != null) {
        K += c.weight * c.grade; kept.push(c);
        if (c.minGrade != null && c.grade < c.minGrade - 1e-9) broken.push(c);
      } else {
        W += c.weight; redo.push(c);
        if (c.minGrade != null) floor = Math.max(floor, c.minGrade);
      }
    });
    if (!W) return { kept: kept, redo: redo, broken: broken, none: true, final: K / 100 };
    const raw = (target * 100 - K) / W;
    const need = Math.max(raw, floor, 0);
    return { kept: kept, redo: redo, broken: broken, need: need, atMin: floor > raw && floor > 0, possible: need <= 10 + 1e-9 && !broken.length };
  }

  /**
   * Bloques con nota por debajo de su mínimo, de las asignaturas a la vista. closed: ya está todo
   * calificado; si no, need es la nota que hace falta en lo que queda de ese bloque.
   */
  function belowMin() {
    const out = [];
    scopedSubjects().forEach(function (s) {
      const ev = S.recordOf(s.id) ? null : evaluation(s.id);
      if (ev) ev.comps.forEach(function (c) {
        if (c.minGrade == null || c.grade == null || c.grade >= c.minGrade - EPS) return;
        const closed = c.pendingW <= EPS;
        const need = closed ? null : Math.ceil((c.minGrade * c.weight - c.sum) / c.pendingW * 100 - EPS) / 100;
        out.push({ subject: s, comp: c, closed: closed, need: need, possible: !closed && need <= 10 + EPS });
      });
    });
    return out.sort(function (a, b) { return a.possible - b.possible; });
  }

  /**
   * Convocatorias gastadas de una asignatura, sumando lo que se ha indicado en cada curso.
   * unknown: cursos sin indicar (entonces left es un máximo). null si no hay nada que contar.
   */
  function calls(sid) {
    const s = S.subject(sid);
    if (!s || (!s.attempts.length && !s.callsNow)) return null;
    const used = s.attempts.reduce(function (n, a) { return n + (a.calls || 0); }, 0) + (s.callsNow || 0);
    const max = S.settings().maxCalls;
    return { used: used, unknown: s.attempts.filter(function (a) { return a.calls == null; }).length, max: max, left: max == null ? null : Math.max(0, max - used) };
  }

  /** Para el inicio y el resumen: con sistema, la nota actual y, si solo queda un bloque, qué necesita para aprobar. */
  function gradeSummary(sid) {
    const ev = evaluation(sid);
    if (!ev) { const g = grades(sid); return g ? { mode: 'simple', g: g } : null; }
    let need = null;
    if (ev.gradedW > EPS && ev.valid && ev.pending.length === 1) {
      const r = simulate(ev, {});
      if (r && r.mode === 'need' && !r.fails.length) need = { comp: r.comp, value: r.needs[0].need, possible: r.needs[0].possible, atMin: r.needs[0].atMin };
    }
    // Con objetivo propio: lo que necesitas para llegar a él (si solo queda un bloque).
    let toTarget = null;
    if (ev.target != null && ev.gradedW > EPS && ev.valid && ev.pending.length === 1) {
      const r2t = simulate(ev, {});
      const n = r2t && r2t.mode === 'need' ? r2t.needs.find(function (x) { return x.target === ev.target; }) : null;
      if (n && !r2t.fails.length) toTarget = { comp: r2t.comp, value: n.need, possible: n.possible };
    }
    return { mode: 'scheme', ev: ev, need: need, toTarget: toTarget };
  }

  /* ── Expediente ────────────────────────────────────────────
     Media = Σ (créditos × nota) ÷ Σ créditos de las aprobadas CON nota numérica
     (la fórmula del RD 1125/2003). Las reconocidas sin nota cuentan en créditos,
     no en la media. La matrícula de honor cuenta con su nota numérica. */
  function recordStats(list) {
    let credits = 0, wSum = 0, wCred = 0, sSum = 0, sN = 0, noCredits = 0, recognized = 0, honors = 0;
    list.forEach(function (r) {
      credits += r.credits || 0;
      if (r.recognized) recognized++;
      if (r.honors) honors++;
      if (r.grade == null || r.recognized) return;
      sSum += r.grade; sN++;
      if (r.credits > 0) { wSum += r.grade * r.credits; wCred += r.credits; } else noCredits++;
    });
    return {
      count: list.length, credits: credits, recognized: recognized, honors: honors, graded: sN, noCredits: noCredits,
      avg: wCred > 0 ? wSum / wCred : null, simple: sN ? sSum / sN : null, wSum: wSum, wCred: wCred
    };
  }

  /** Media con la que acabarías sacando x de media en los créditos que quedan. t: transcript(). */
  function finalAverage(t, x) {
    if (!t.remaining) return t.avg;
    return (t.wSum + x * t.remaining) / (t.wCred + t.remaining);
  }

  /**
   * Media objetivo: qué media hace falta en los créditos que quedan para acabar
   * con la media que quieres. Supone que todo lo que queda se aprueba con nota
   * (lo reconocido sin nota no entra en la media). Sin créditos totales, sin objetivo
   * o sin créditos por delante → null o su motivo; nunca se inventa.
   */
  function targetAverage(t) {
    t = t || transcript();
    const target = S.settings().targetAverage;
    if (target == null) return null;
    if (!t.total) return { target: target, missing: 'total' };
    const rem = t.remaining;
    if (!rem) return { target: target, done: true, avg: t.avg, reached: t.avg != null && t.avg >= target - 1e-9 };
    const all = t.wCred + rem;
    const need = (target * all - t.wSum) / rem;
    return {
      target: target, remaining: rem, need: need,
      level: need > 10 + 1e-9 ? 'impossible' : need <= 5 + 1e-9 ? 'safe' : 'need',
      max: (t.wSum + 10 * rem) / all,           // con un 10 en todo lo que queda
      min: (t.wSum + 5 * rem) / all,            // aprobando todo con un 5
      inProgress: t.inProgress
    };
  }

  /* ── Asistencia ────────────────────────────────────────────
     Faltas permitidas = las que diga la guía (número), o las que deja el % mínimo
     sobre las clases totales (las del calendario, o las que se pongan a mano).
     Solo cuenta las faltas que apuntas: no adivina nada. */
  function attendance(sid) {
    const s = S.subject(sid);
    if (!s) return null;
    const a = s.attendance, today = U.todayKey();
    const classes = S.events().filter(function (e) { return e.subjectId === sid && e.kind === 'class'; });
    const classDays = new Set(classes.map(function (e) { return e.date; }));
    const held = classes.filter(function (e) { return e.date <= today; }).length;
    const total = a.total || classes.length || null;
    const counted = s.absences.filter(function (x) { return a.justifiedCount || !x.justified; }).length;
    let limit = null;
    if (a.max != null) limit = a.max;
    else if (a.minPct != null && total) limit = Math.floor(total * (100 - a.minPct) / 100 + 1e-9);
    const left = limit != null ? limit - counted : null;
    // % de asistencia solo con las clases del calendario que ya han pasado.
    const missedHeld = s.absences.filter(function (x) { return x.date <= today && classDays.has(x.date); }).length;
    return {
      absences: s.absences.length, counted: counted, justified: s.absences.filter(function (x) { return x.justified; }).length,
      limit: limit, left: left, total: total, totalFrom: a.total ? 'manual' : classes.length ? 'calendar' : null,
      held: held, pct: held ? Math.max(0, held - missedHeld) / held : null,
      needsTotal: a.max == null && a.minPct != null && !total,
      level: limit == null ? null : left < 0 ? 'over' : left === 0 ? 'none' : left <= Math.max(1, Math.round(limit * 0.25)) ? 'low' : 'ok'
    };
  }

  /** Asignaturas activas cerca del límite de faltas o pasadas, de peor a mejor. */
  function attendanceAlerts() {
    const rank = { over: 0, none: 1, low: 2 };
    return scopedSubjects().map(function (s) { return { subject: s, a: attendance(s.id) }; })
      .filter(function (x) { return x.a && rank[x.a.level] != null; })
      .sort(function (x, y) { return rank[x.a.level] - rank[y.a.level] || x.a.left - y.a.left; });
  }

  function transcript() {
    const list = S.records();
    const st = S.settings();
    const res = recordStats(list);
    const years = [];
    list.forEach(function (r) {
      let y = years.find(function (x) { return x.year === r.year; });
      if (!y) { y = { year: r.year, items: [] }; years.push(y); }
      y.items.push(r);
    });
    years.forEach(function (y) { Object.assign(y, recordStats(y.items)); });
    const types = {};
    list.forEach(function (r) { if (r.type) types[r.type] = (types[r.type] || 0) + (r.credits || 0); });
    res.years = years;
    const req = st.creditsByType || {};
    res.byType = U.RECORD_TYPES.filter(function (t) { return t.id && (types[t.id] != null || req[t.id] != null); })
      .map(function (t) {
        const need = req[t.id] != null ? req[t.id] : null;
        return { id: t.id, name: t.name, credits: types[t.id] || 0, required: need, left: need != null ? Math.max(0, need - (types[t.id] || 0)) : null };
      });
    res.total = st.degreeCredits;
    res.remaining = st.degreeCredits ? Math.max(0, st.degreeCredits - res.credits) : null;
    // Créditos de las asignaturas activas que aún no están en el expediente (no es una previsión: solo lo que estás cursando).
    res.inProgress = S.subjects({ archived: false })
      .filter(function (s) { return !S.recordOf(s.id); })
      .reduce(function (n, s) { return n + (s.credits || 0); }, 0);
    return res;
  }

  /** Calificación en palabras (escala española). No hay matrícula de honor: la concede el profesorado. */
  function gradeLabel(n) {
    const x = r2(n);
    return x < 5 ? 'Suspenso' : x < 7 ? 'Aprobado' : x < 9 ? 'Notable' : 'Sobresaliente';
  }

  /* ── Tiempo de estudio ───────────────────────────────────────
     Solo suma sesiones registradas (cronómetro o a mano). Cada sesión cuenta
     entera en el día en que empezó. */

  /** Total de una selección de sesiones. f: { subjectId, unitId, from, to } (fechas incluidas). */
  function studyTotals(f) {
    const o = f || {};
    let minutes = 0, count = 0, last = null;
    S.sessions(o.subjectId).forEach(function (x) {
      if (o.unitId && x.unitId !== o.unitId) return;
      if (o.from && x.date < o.from) return;
      if (o.to && x.date > o.to) return;
      minutes += x.minutes;
      count++;
      if (!last) last = x;                   // vienen de la más reciente a la más antigua
    });
    return { minutes: minutes, count: count, last: last };
  }

  /**
   * Semana de lunes a domingo que contiene `key`: minutos por día y por asignatura.
   * Devuelve null si no hay ninguna sesión registrada (nunca): así la vista no
   * enseña un gráfico de ceros que parezca un dato.
   */
  function studyWeek(key) {
    if (!S.counts().sessions) return null;
    const start = U.weekStart(key || U.todayKey());
    const end = U.addDays(start, 6);
    const days = [];
    for (let i = 0; i < 7; i++) days.push({ date: U.addDays(start, i), minutes: 0, parts: {} });
    const bySubject = {};
    let total = 0, count = 0;
    S.sessions().forEach(function (x) {
      if (x.date < start || x.date > end) return;
      const d = days[U.daysBetween(start, x.date)];
      d.minutes += x.minutes;
      d.parts[x.subjectId] = (d.parts[x.subjectId] || 0) + x.minutes;
      bySubject[x.subjectId] = (bySubject[x.subjectId] || 0) + x.minutes;
      total += x.minutes;
      count++;
    });
    const subjects = Object.keys(bySubject).map(function (sid) { return { subjectId: sid, minutes: bySubject[sid] }; })
      .sort(function (a, b) { return b.minutes - a.minutes; });
    return { start: start, end: end, days: days, total: total, count: count, subjects: subjects };
  }

  /* ── Repaso espaciado ───────────────────────────────────────
     Intervalos fijos desde el último estudio o repaso: 1, 3, 7, 14, 30 y 60 días
     (y luego cada 60). Sale del historial de estados del tema; no mide lo que
     se recuerda, solo cuándo toca volver a mirarlo. */
  const REVIEW_DAYS = [1, 3, 7, 14, 30, 60];

  function reviewInfo(u) {
    if (!DONE[u.status]) return null;
    // La «racha» empieza la última vez que pasó de sin estudiar/en curso a estudiado o repasado.
    let i = u.history.length - 1;
    while (i >= 0 && DONE[u.history[i].s]) i--;
    const run = u.history.slice(i + 1);
    const last = run.length ? run[run.length - 1].at : (u.statusAt || u.updatedAt);
    const stage = Math.max(0, run.length - 1);
    const lastKey = U.toKey(new Date(last));
    const due = U.addDays(lastKey, REVIEW_DAYS[Math.min(stage, REVIEW_DAYS.length - 1)]);
    return { unit: u, stage: stage, last: lastKey, due: due, reviews: stage };
  }

  /** Temas de asignaturas activas con repaso: los que tocan hasta `until` (hoy por defecto), el más atrasado primero. */
  function reviews(until) {
    const limit = until || U.todayKey();
    const out = [];
    scopedSubjects().forEach(function (s) {
      liveUnits(s.id).forEach(function (u) {
        const r = reviewInfo(u);
        if (r && r.due <= limit) out.push(r);
      });
    });
    return out.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
  }

  /* ── Objetivo semanal ────────────────────────────────────── */

  /** Asignaturas activas con objetivo: minutos registrados esta semana (lunes a domingo) frente al objetivo. */
  function weekGoals() {
    const start = U.weekStart(U.todayKey());
    return scopedSubjects().filter(function (s) { return s.weeklyGoal; }).map(function (s) {
      const t = studyTotals({ subjectId: s.id, from: start, to: U.addDays(start, 6) });
      return { subject: s, minutes: t.minutes, goal: s.weeklyGoal, pct: Math.min(1, t.minutes / s.weeklyGoal) };
    });
  }

  /* ── Plan de estudio ───────────────────────────────────────
     Reparte los temas sin estudiar de cada examen próximo entre hoy y el día
     antes del examen, con los minutos libres que el usuario pone para cada día
     de la semana. Primero lo del examen más cercano. Lo que un tema necesita:
     lo que te han llevado de media los temas ya estudiados de esa asignatura
     (si hay al menos 2 con sesiones) o tu estimación; menos lo ya registrado en
     ese tema. Se recalcula cada vez: lo que no se hace pasa a los días siguientes. */
  const PLAN_HORIZON = 60;
  const MIN_CHUNK = 15;

  function topicEstimate(sid, fallback) {
    const done = S.units(sid).filter(function (u) { return DONE[u.status]; });
    const mins = done.map(function (u) { return studyTotals({ subjectId: sid, unitId: u.id }).minutes; }).filter(function (m) { return m > 0; });
    if (mins.length >= 2) {
      return { minutes: Math.round(mins.reduce(function (a, b) { return a + b; }, 0) / mins.length), source: 'measured', n: mins.length };
    }
    return fallback ? { minutes: fallback, source: 'assumed', n: 0 } : null;
  }

  function plan() {
    const st = S.settings();
    if (!st.studyDays || !st.studyDays.some(function (m) { return m > 0; })) return { ready: false, reason: 'days' };
    const today = U.todayKey();
    const estimates = {};
    const missing = [];
    const tasks = [];
    const seen = new Set();
    upcoming({ group: 'exam', days: PLAN_HORIZON }).forEach(function (a) {
      if (a.date <= today) return;                         // hoy es el examen: ya no hay días antes
      const deadline = U.addDays(a.date, -1);
      assessmentUnits(a).units.forEach(function (u) {
        if (DONE[u.status] || seen.has(u.id)) return;
        seen.add(u.id);
        if (!(u.subjectId in estimates)) estimates[u.subjectId] = topicEstimate(u.subjectId, st.topicMinutes);
        const est = estimates[u.subjectId];
        if (!est) { if (missing.indexOf(u.subjectId) < 0) missing.push(u.subjectId); return; }
        const logged = studyTotals({ subjectId: u.subjectId, unitId: u.id }).minutes;
        const need = Math.max(MIN_CHUNK, Math.ceil((est.minutes - logged) / 5) * 5);
        tasks.push({ unit: u, assessment: a, deadline: deadline, need: need, left: need, logged: logged });
      });
    });
    if (missing.length) return { ready: false, reason: 'estimate', missing: missing };

    const days = [];
    const last = tasks.reduce(function (m, t) { return t.deadline > m ? t.deadline : m; }, today);
    const todayDone = studyTotals({ from: today, to: today }).minutes;
    for (let d = today; d <= last; d = U.addDays(d, 1)) {
      const dow = (U.fromKey(d).getDay() + 6) % 7;
      const cap = st.studyDays[dow];
      let free = d === today ? Math.max(0, cap - todayDone) : cap;
      const day = { date: d, cap: cap, free: free, items: [], used: 0 };
      tasks.forEach(function (t) {
        if (free < Math.min(MIN_CHUNK, t.left) || t.left <= 0 || t.deadline < d) return;
        const m = Math.min(free, t.left);
        day.items.push({ unit: t.unit, assessment: t.assessment, minutes: m, partial: m < t.need, first: t.left === t.need });
        t.left -= m;
        free -= m;
        day.used += m;
      });
      days.push(day);
    }
    // Lo que no cabe antes de su examen, por examen.
    const short = [];
    tasks.forEach(function (t) {
      if (t.left <= 0) return;
      let x = short.find(function (s) { return s.assessment.id === t.assessment.id; });
      if (!x) { x = { assessment: t.assessment, minutes: 0, units: 0 }; short.push(x); }
      x.minutes += t.left;
      x.units++;
    });
    const total = tasks.reduce(function (n, t) { return n + t.need; }, 0);
    return { ready: true, days: days, tasks: tasks.length, total: total, short: short, estimates: estimates, todayDone: todayDone };
  }

  /* ── Rendimiento ───────────────────────────────────────────
     Puntos débiles SOLO con lo que el usuario ha marcado: su confianza (1–5),
     sus errores sin resolver y los repasos que tocan cerca de un examen. Cada
     tema lleva sus motivos escritos; no hay puntuación ni porcentaje de dominio. */
  const LOW_CONF = 2;
  const REVIEW_NEAR_EXAM = 14;

  /** Para cada tema, el examen pendiente más cercano en el que entra. */
  function nextExamByUnit() {
    const map = {};
    upcoming({ group: 'exam' }).forEach(function (a) {
      assessmentUnits(a).units.forEach(function (u) { if (!map[u.id]) map[u.id] = a; });
    });
    return map;
  }

  function weaknesses(opts) {
    const o = opts || {};
    const today = U.todayKey();
    const exams = nextExamByUnit();
    const out = [];
    scopedSubjects().forEach(function (s) {
      if (o.subjectId && s.id !== o.subjectId) return;
      liveUnits(s.id).forEach(function (u) {
        const a = exams[u.id] || null;
        const days = a ? U.daysBetween(today, a.date) : null;
        const reasons = [];
        if (u.confidence != null && u.confidence <= LOW_CONF) {
          reasons.push({ kind: 'conf', text: 'Te pusiste un ' + u.confidence + ' de 5 (' + U.nameOf(U.CONF_LEVELS, u.confidence).toLowerCase() + ')' });
        }
        const open = u.mistakes.filter(function (m) { return !m.resolved; }).length;
        if (open) reasons.push({ kind: 'mistakes', text: U.plural(open, 'error sin resolver', 'errores sin resolver') });
        const r = reviewInfo(u);
        if (r && r.due <= today && days != null && days <= REVIEW_NEAR_EXAM) {
          reasons.push({ kind: 'review', text: 'Toca repasarlo ' + (r.due === today ? 'hoy' : 'desde el ' + U.fmtDate(r.due)) });
        }
        if (reasons.length) out.push({ unit: u, subject: s, reasons: reasons, exam: a, days: days, open: open });
      });
    });
    // Primero lo que entra antes en un examen; después, más motivos y menos confianza.
    return out.sort(function (x, y) {
      const dx = x.days == null ? Infinity : x.days, dy = y.days == null ? Infinity : y.days;
      if (dx !== dy) return dx - dy;
      if (x.reasons.length !== y.reasons.length) return y.reasons.length - x.reasons.length;
      return (x.unit.confidence || 6) - (y.unit.confidence || 6);
    });
  }

  /** Por asignatura activa: temas autoevaluados, con confianza baja y errores sin resolver. */
  function selfAssessment() {
    return scopedSubjects().map(function (s) {
      const list = liveUnits(s.id);
      const c = { subject: s, units: list.length, rated: 0, low: 0, levels: [0, 0, 0, 0, 0], open: 0, resolved: 0 };
      list.forEach(function (u) {
        if (u.confidence) { c.rated++; c.levels[u.confidence - 1]++; if (u.confidence <= LOW_CONF) c.low++; }
        u.mistakes.forEach(function (m) { if (m.resolved) c.resolved++; else c.open++; });
      });
      return c;
    });
  }

  /** Notas de una asignatura en orden de fecha, sobre 10. Las que no tienen fecha no entran (se cuentan). */
  function gradeSeries(sid) {
    const done = S.assessments(sid).filter(function (a) { return a.status === 'done' && a.grade != null && a.maxGrade > 0; });
    const points = done.filter(function (a) { return a.date; })
      .map(function (a) { return { label: a.title || U.nameOf(U.ASSESSMENT_TYPES, a.type), date: a.date, value: a.grade / a.maxGrade * 10, raw: a.grade, max: a.maxGrade, id: a.id }; })
      .sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
    return { points: points, undated: done.length - points.length };
  }

  /** Media del expediente de cada curso, del más antiguo al más reciente (solo cursos con nota). */
  function yearSeries() {
    const t = transcript();
    if (!t) return [];
    return t.years.filter(function (y) { return y.year && y.avg != null; })
      .map(function (y) { return { label: 'Curso ' + y.year, short: y.year, value: y.avg, credits: y.credits }; })
      .sort(function (x, y) { return x.short < y.short ? -1 : 1; });
  }

  return {
    weaknesses, selfAssessment, gradeSeries, yearSeries, LOW_CONF,
    reviewInfo, reviews, REVIEW_DAYS, weekGoals, plan,
    isExam, unitCounts, subjectProgress, assessmentUnits, coverage, upcoming, overdue, nextAssessment, studyQueue, grades,
    inScope, scopeOn, scopedSubjects, scope, setScope, isBehind,
    evaluation, block, combine, kindGrades, belowMin, calls, liveUnits, simulate, compGradeWith, gradeSummary, gradeLabel, transcript, targetAverage, finalAverage, extraNeed,
    attendance, attendanceAlerts,
    studyTotals, studyWeek
  };
})();
