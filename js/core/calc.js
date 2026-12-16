/* University OS — indicadores derivados. Funciones puras sobre el store.
   Regla de oro: solo se calcula con lo que el usuario ha registrado. Ningún
   indicador se inventa; si no hay datos, se devuelve null y la vista lo dice. */
UOS.calc = (function () {
  'use strict';

  const U = UOS.utils;
  const S = UOS.store;

  const DONE = { studied: true, reviewed: true };

  function isExam(a) { return (U.byId(U.ASSESSMENT_TYPES, a.type) || {}).group === 'exam'; }

  function activeSubjectIds() {
    return new Set(S.subjects({ archived: false }).map(function (s) { return s.id; }));
  }

  /** Recuento de temas por estado. pct es null si no hay temas (no 0 %: no hay dato). */
  function unitCounts(list) {
    const c = { total: list.length, pending: 0, studying: 0, studied: 0, reviewed: 0, done: 0, pct: null };
    list.forEach(function (u) { c[u.status]++; if (DONE[u.status]) c.done++; });
    if (c.total) c.pct = c.done / c.total;
    return c;
  }
  function subjectProgress(sid) { return unitCounts(S.units(sid)); }

  /** Temas que entran en una evaluación: los marcados o, si no se marcó ninguno, todo el temario. */
  function assessmentUnits(a) {
    const all = S.units(a.subjectId);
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
      S.subjects({ archived: false }).forEach(function (s) {
        S.units(s.id).forEach(function (u) {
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

  function evaluation(sid) {
    const s = S.subject(sid);
    if (!s || !s.evaluation.length) return null;
    const list = S.assessments(sid);
    const comps = s.evaluation.map(function (c) {
      const w = c.weight || 0;
      const linked = list.filter(function (a) { return a.componentId === c.id; });
      const graded = linked.filter(function (a) { return a.status === 'done' && a.grade != null; });
      const own = linked.length > 1 && linked.every(function (a) { return a.weight != null && a.weight > 0; });
      const tot = own ? linked.reduce(function (n, a) { return n + a.weight; }, 0) : linked.length;
      let gradedW = 0, sum = 0;
      if (linked.length) {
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
        id: c.id, name: c.name, weight: w, minGrade: c.minGrade, direct: !linked.length, directGrade: c.grade,
        linked: linked, graded: graded.length, ownWeights: own,
        gradedW: gradedW, sum: sum, pendingW: Math.max(0, w - gradedW),
        grade: gradedW > EPS ? sum / gradedW : (w === 0 && c.grade != null ? c.grade : null)
      };
    });
    const weightSum = comps.reduce(function (n, c) { return n + c.weight; }, 0);
    const gradedW = comps.reduce(function (n, c) { return n + c.gradedW; }, 0);
    const sum = comps.reduce(function (n, c) { return n + c.sum; }, 0);
    const res = {
      comps: comps, weightSum: weightSum, valid: Math.abs(weightSum - 100) < 0.01,
      gradedW: gradedW, points: sum / 100, current: gradedW > EPS ? sum / gradedW : null, sum: sum,
      pending: comps.filter(function (c) { return c.pendingW > EPS; }),
      loose: list.filter(function (a) { return !a.componentId; }),
      fails: comps.filter(function (c) { return c.pendingW <= EPS && c.minGrade != null && c.grade != null && c.grade < c.minGrade - EPS; }),
      notes: s.evaluationNotes
    };
    if (res.valid && !res.pending.length) {
      res.final = sum / 100;
      res.passed = r2(res.final) >= PASS && !res.fails.length;
    }
    return res;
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
    const needs = [5, 7, 9].map(function (t) {
      const raw = (t * 100 - sum) / x.pendingW;
      const need = Math.max(raw, minNeed, 0);
      return { target: t, need: Math.ceil(need * 100 - EPS) / 100, atMin: minNeed > 0 && minNeed >= raw, possible: need <= 10 + EPS };
    });
    return { mode: 'need', comp: x, needs: needs, minNeed: minNeed, fails: fails };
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
    return { mode: 'scheme', ev: ev, need: need };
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

  return {
    isExam, unitCounts, subjectProgress, assessmentUnits, coverage, upcoming, overdue, nextAssessment, studyQueue, grades,
    evaluation, simulate, compGradeWith, gradeSummary, gradeLabel,
    studyTotals, studyWeek
  };
})();
