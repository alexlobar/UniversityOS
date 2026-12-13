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
    studyTotals, studyWeek
  };
})();
