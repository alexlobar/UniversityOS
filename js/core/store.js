/* University OS — el estado de la app.
   Es la ÚNICA capa que escribe datos. Carga todos los metadatos a memoria (son
   pequeños), los sanea, mantiene la integridad entre colecciones y avisa con
   eventos. Los archivos (blobs) se leen solo cuando hacen falta.
   No toca el DOM. */
UOS.store = (function () {
  'use strict';

  const U = UOS.utils;
  const D = UOS.db;

  // Esquema de las copias exportadas (2: sesiones y eventos; 3: sistema de evaluación y trabajos;
  // 4: expediente y datos del grado; 5: plan de estudio y objetivo semanal; 6: confianza y
  // errores de cada tema; 7: asistencia, media objetivo y pomodoro; 8: asignaturas arrastradas
  // y aspecto; 9: etiquetas de temas, historial de notas y créditos por carácter; 10: curso de la carrera y nota objetivo; 11: créditos por curso, plan de matrícula y requisitos; 12: medias puestas a mano; 13: convocatorias y material del curso pasado). Sube aunque la base de datos no cambie: así una app anterior
  // rechaza la copia en vez de importarla perdiendo los campos nuevos.
  const SCHEMA = 13;
  const MAX_COMPONENTS = 20;              // bloques del sistema de evaluación de una asignatura
  const MAX_MEMBERS = 12;                 // integrantes de un trabajo en grupo
  const MAX_MISTAKES = 100;               // errores apuntados por tema
  const MAX_ABSENCES = 400;               // faltas apuntadas por asignatura
  const MAX_ATTEMPTS = 20;                // cursos en que se suspendió (asignatura arrastrada)
  const BACKUP_KIND = 'university-os-backup';
  const COLS = ['subjects', 'units', 'documents', 'notes', 'assessments', 'sessions', 'events', 'records'];
  // Colecciones que no existen sin su asignatura (los eventos y el expediente sí: su asignatura es opcional).
  const LOOSE_COLS = ['events', 'records'];
  const CHILD_COLS = ['units', 'documents', 'notes', 'assessments', 'sessions'];
  const UNIT_LINKED = ['documents', 'notes', 'sessions'];   // con unitId opcional
  const MAX_SERIES = 60;                  // eventos de una serie semanal (más de un curso)

  const state = emptyState();
  const memFiles = new Map();             // archivos en memoria si no se puede guardar
  const texts = new Map();                // fileId → texto sacado del documento (ver loadTexts)
  const listeners = new Set();
  let saving = true;                      // false: IndexedDB no disponible (modo sin guardado)
  let loadError = null;
  let pending = 0;
  // Varias pestañas a la vez (ver «Otras pestañas»): última marca de escritura que conoce esta.
  let known = null;
  let writes = 0;

  function emptyState() {
    return {
      subjects: new Map(), units: new Map(), documents: new Map(), notes: new Map(), assessments: new Map(),
      sessions: new Map(), events: new Map(), records: new Map(),
      settings: defaultSettings(), fileIds: new Set(), timer: null,
      deleted: new Map()                  // 'col:id' → { col, id, at }: lo borrado, para combinar sin resucitarlo
    };
  }

  function defaultSettings() {
    return {
      name: '', academicYear: '', degreeName: '', degreeCredits: null, maxCalls: null, creditsByType: {}, creditsPerLevel: null, enrolPlan: [], enrolPlanNames: {}, enrolPlanActive: 'A', requirements: [], theme: 'auto', backupEveryDays: 14, lastBackupAt: 0, pinnedFolds: [],
      studyDays: null, topicMinutes: null, seenVersion: '', targetAverage: null,
      pomodoro: { on: false, work: 25, rest: 5, longRest: 15 },
      // Aspecto de este dispositivo: color principal, letra y densidad; barra del móvil; tarjetas del inicio.
      look: { accent: 'indigo', text: 'normal', density: 'comfy' },
      tabbar: U.TABBAR_DEFAULT.slice(),
      dash: { order: [], hidden: [] },
      scope: { semester: '', level: '' }, scopeMode: 'shared', scopes: {}, tableCols: {}
    };
  }

  /* ── Saneado ─────────────────────────────────────────────────
     Todo lo que entra (al cargar y al importar) pasa por aquí: se validan los
     tipos, se rellenan los campos que faltan y se descartan los desconocidos.
     Un campo nuevo se añade SOLO aquí, con su valor por defecto. */

  const txt = function (v, max) {
    if (typeof v === 'number' && isFinite(v)) v = String(v);
    return typeof v === 'string' ? v.slice(0, max) : '';
  };
  const idOf = function (v) { return typeof v === 'string' && v ? v.slice(0, 80) : (typeof v === 'number' ? String(v) : ''); };
  const numOrNull = function (v, min, max) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
  };
  const stamp = function (v, fallback) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : fallback; };
  const pick = function (v, list, def) { return U.byId(list, v) ? v : def; };
  const order = function (v) { return typeof v === 'number' && isFinite(v) ? v : 0; };

  /** Sistema de evaluación de la guía docente: bloques con peso (%), nota mínima y,
      si el bloque no tiene evaluaciones (participación…), su nota directa. Todo sobre 10. */
  /** Historial de una nota: las notas que tuvo antes de cambiarla ({ g, max, at }), hasta 12. */
  function cleanGradeLog(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (h) { return h && numOrNull(h.g, 0, 1000) != null; })
      .map(function (h) { return { g: numOrNull(h.g, 0, 1000), max: numOrNull(h.max, 1, 1000) || 10, at: stamp(h.at, Date.now()) }; })
      .slice(-12);
  }

  /** Etiquetas de un tema (las de U.UNIT_TAGS, sin repetir). */
  function cleanTags(list) {
    if (!Array.isArray(list)) return [];
    return U.UNIT_TAGS.map(function (t) { return t.id; }).filter(function (id) { return list.indexOf(id) > -1; });
  }

  function cleanEvaluation(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    list.forEach(function (c) {
      const id = c && idOf(c.id);
      if (!id || seen.has(id) || out.length >= MAX_COMPONENTS) return;
      seen.add(id);
      out.push({
        id: id,
        name: txt(c.name, 80).trim() || 'Bloque sin nombre',
        weight: numOrNull(c.weight, 0, 100),
        minGrade: numOrNull(c.minGrade, 0, 10),
        grade: numOrNull(c.grade, 0, 10),
        fixed: !!c.fixed && numOrNull(c.grade, 0, 10) != null,   // media a mano: manda sobre la de sus evaluaciones
        kept: !!c.kept && numOrNull(c.grade, 0, 10) != null,     // y te la guardan de otro curso
        log: cleanGradeLog(c.log)
      });
    });
    return out;
  }

  /** Errores apuntados en un tema (ejercicios, exámenes de práctica…). */
  function cleanMistakes(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    const now = Date.now();
    list.forEach(function (m) {
      const id = m && idOf(m.id);
      const text = m && txt(m.text, 500).trim();
      if (!id || !text || seen.has(id) || out.length >= MAX_MISTAKES) return;
      seen.add(id);
      out.push({
        id: id, text: text, fix: txt(m.fix, 1000).trim(), source: txt(m.source, 120).trim(),
        resolved: !!m.resolved, resolvedAt: m.resolved ? numOrNull(m.resolvedAt, 0, 9e15) : null,
        at: stamp(m.at, now)
      });
    });
    return out;
  }
  const confOf = function (v) { const n = numOrNull(v, 1, 5); return n == null ? null : Math.round(n); };

  /** Asistencia: el límite de la guía docente (faltas o % mínimo) y las faltas apuntadas. */
  function cleanAttendance(r) {
    const a = r && typeof r === 'object' ? r : {};
    const int = function (v, min, max) { const n = numOrNull(v, min, max); return n == null ? null : Math.round(n); };
    return {
      max: int(a.max, 0, 300),            // faltas permitidas
      minPct: numOrNull(a.minPct, 1, 100),  // o asistencia mínima, en %
      total: int(a.total, 1, 500),        // clases en total (si no salen del calendario)
      justifiedCount: a.justifiedCount !== false
    };
  }
  function cleanAbsences(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    const now = Date.now();
    list.forEach(function (x) {
      const id = x && idOf(x.id);
      if (!id || seen.has(id) || !U.isKey(x.date) || out.length >= MAX_ABSENCES) return;
      seen.add(id);
      out.push({ id: id, date: x.date, justified: !!x.justified, note: txt(x.note, 200).trim(), at: stamp(x.at, now) });
    });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  function wholeOrNull(v, min, max) { const n = numOrNull(v, min, max); return n == null ? null : Math.round(n); }

  /** Material del curso pasado: { id de tema, documento o apunte: 'ok' | 'check' | 'old' }. */
  function cleanReuse(r) {
    const out = {};
    if (!r || typeof r !== 'object' || Array.isArray(r)) return out;
    Object.keys(r).slice(0, 5000).forEach(function (k) { if (idOf(k) && U.byId(U.REUSE, r[k])) out[k] = r[k]; });
    return out;
  }

  /** Cursos en que la asignatura no se aprobó y se arrastró al siguiente: la nota y lo que había. */
  function cleanAttempts(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    const now = Date.now();
    list.forEach(function (x) {
      const id = x && idOf(x.id);
      if (!id || seen.has(id) || out.length >= MAX_ATTEMPTS) return;
      seen.add(id);
      out.push({
        id: id,
        year: U.academicYear(x.year),
        grade: x.noShow ? null : numOrNull(x.grade, 0, 10),
        noShow: !!x.noShow,                       // no presentado
        absences: Math.round(numOrNull(x.absences, 0, MAX_ABSENCES) || 0),
        calls: wholeOrNull(x.calls, 0, 4),        // convocatorias gastadas ese curso (null = sin indicar)
        blocks: (Array.isArray(x.blocks) ? x.blocks : []).slice(0, MAX_COMPONENTS).map(function (b) {
          return { name: txt(b && b.name, 80).trim() || 'Bloque', grade: numOrNull(b && b.grade, 0, 10) };
        }),
        at: stamp(x.at, now)
      });
    });
    // Del más antiguo al más reciente: por curso y, si falta en alguno, por cuándo se apuntó.
    return out.sort(function (a, b) { return a.at - b.at; })
      .sort(function (a, b) { return a.year === b.year ? 0 : a.year < b.year ? -1 : 1; });
  }

  function cleanLook(r) {
    const l = r && typeof r === 'object' ? r : {};
    return {
      accent: pick(l.accent, U.ACCENTS, 'indigo'),
      text: pick(l.text, U.TEXT_SIZES, 'normal'),
      density: pick(l.density, U.DENSITIES, 'comfy')
    };
  }
  /** Los 4 botones de la barra del móvil (Ajustes va siempre al final). */
  function cleanTabbar(list) {
    const ok = Array.isArray(list) ? list.filter(function (id, i) { return U.byId(U.NAV_ITEMS, id) && list.indexOf(id) === i; }) : [];
    return ok.length === U.TABBAR_DEFAULT.length ? ok : U.TABBAR_DEFAULT.slice();
  }
  function cleanDash(r) {
    const d = r && typeof r === 'object' ? r : {};
    const ids = function (list) {
      return Array.isArray(list) ? list.filter(function (id, i) { return U.byId(U.DASH_CARDS, id) && list.indexOf(id) === i; }) : [];
    };
    return { order: ids(d.order), hidden: ids(d.hidden) };
  }

  function cleanPomodoro(r) {
    const p = r && typeof r === 'object' ? r : {};
    const int = function (v, min, max, def) { const n = numOrNull(v, min, max); return n == null ? def : Math.round(n); };
    return { on: !!p.on, work: int(p.work, 5, 120, 25), rest: int(p.rest, 1, 60, 5), longRest: int(p.longRest, 0, 60, 15) };
  }

  function cleanMembers(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    list.forEach(function (m) {
      const n = txt(m, 60).trim();
      if (n && out.indexOf(n) < 0 && out.length < MAX_MEMBERS) out.push(n);
    });
    return out;
  }

  const CLEAN = {
    subjects: function (r) {
      if (!r || !idOf(r.id)) return null;
      const now = Date.now();
      return {
        id: idOf(r.id),
        name: txt(r.name, 120).trim() || 'Asignatura sin nombre',
        code: txt(r.code, 40).trim(),
        teacher: txt(r.teacher, 120).trim(),
        teacherEmail: txt(r.teacherEmail, 160).trim(),
        officeHours: txt(r.officeHours, 300),
        description: txt(r.description, 4000),
        color: pick(r.color, U.SUBJECT_COLORS, 'indigo'),
        credits: numOrNull(r.credits, 0, 60),
        semester: pick(r.semester, U.SEMESTERS, ''),
        level: pick(r.level, U.LEVELS, ''),                     // curso de la carrera (1.º, 2.º…)
        targetGrade: numOrNull(r.targetGrade, 5, 10),          // la nota que quieres sacar (opcional)
        archived: !!r.archived,
        weeklyGoal: numOrNull(r.weeklyGoal, 1, 6000),          // minutos de estudio a la semana (objetivo propio)
        evaluation: cleanEvaluation(r.evaluation),
        evaluationNotes: txt(r.evaluationNotes, 2000),
        attendance: cleanAttendance(r.attendance),
        absences: cleanAbsences(r.absences),
        attempts: cleanAttempts(r.attempts),
        callsNow: wholeOrNull(r.callsNow, 0, 4),               // convocatorias gastadas este curso
        reuse: cleanReuse(r.reuse),
        order: order(r.order),
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    },
    units: function (r) {
      if (!r || !idOf(r.id) || !idOf(r.subjectId)) return null;
      const now = Date.now();
      const history = Array.isArray(r.history) ? r.history
        .filter(function (h) { return h && U.byId(U.UNIT_STATUS, h.s); })
        .map(function (h) { return { s: h.s, at: stamp(h.at, now) }; })
        .slice(-30) : [];
      return {
        id: idOf(r.id),
        subjectId: idOf(r.subjectId),
        title: txt(r.title, 200).trim() || 'Tema sin título',
        order: order(r.order),
        status: pick(r.status, U.UNIT_STATUS, 'pending'),
        statusAt: numOrNull(r.statusAt, 0, 9e15),
        history: history,
        confidence: confOf(r.confidence),                   // autoevaluación 1–5 del usuario (null = sin poner)
        confidenceAt: confOf(r.confidence) == null ? null : numOrNull(r.confidenceAt, 0, 9e15),
        confidenceLog: Array.isArray(r.confidenceLog) ? r.confidenceLog
          .filter(function (h) { return h && confOf(h.v) != null; })
          .map(function (h) { return { v: confOf(h.v), at: stamp(h.at, now) }; })
          .slice(-20) : [],
        mistakes: cleanMistakes(r.mistakes),
        tags: cleanTags(r.tags),
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    },
    documents: function (r) {
      if (!r || !idOf(r.id) || !idOf(r.subjectId)) return null;
      const now = Date.now();
      return {
        id: idOf(r.id),
        subjectId: idOf(r.subjectId),
        unitId: idOf(r.unitId) || null,
        name: txt(r.name, 255).trim() || 'documento',
        category: pick(r.category, U.DOC_CATEGORIES, 'otro'),
        mime: txt(r.mime, 120),
        size: numOrNull(r.size, 0, 1e13) || 0,
        fileId: idOf(r.fileId),
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    },
    notes: function (r) {
      if (!r || !idOf(r.id) || !idOf(r.subjectId)) return null;
      const now = Date.now();
      return {
        id: idOf(r.id),
        subjectId: idOf(r.subjectId),
        unitId: idOf(r.unitId) || null,
        title: txt(r.title, 200),
        body: txt(r.body, 500000),
        pinned: !!r.pinned,
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    },
    assessments: function (r) {
      if (!r || !idOf(r.id) || !idOf(r.subjectId)) return null;
      const now = Date.now();
      return {
        id: idOf(r.id),
        subjectId: idOf(r.subjectId),
        type: pick(r.type, U.ASSESSMENT_TYPES, 'exam'),
        title: txt(r.title, 200).trim(),
        date: U.isKey(r.date) ? r.date : '',
        time: typeof r.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : '',
        place: txt(r.place, 160).trim(),
        weight: numOrNull(r.weight, 0, 100),
        unitIds: Array.isArray(r.unitIds) ? Array.from(new Set(r.unitIds.map(idOf).filter(Boolean))) : [],
        status: r.status === 'done' ? 'done' : 'pending',
        grade: numOrNull(r.grade, 0, 1000),
        maxGrade: numOrNull(r.maxGrade, 1, 1000) || 10,
        componentId: idOf(r.componentId) || null,
        gradeLog: cleanGradeLog(r.gradeLog),
        group: !!r.group,
        members: r.group ? cleanMembers(r.members) : [],
        notes: txt(r.notes, 4000),
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    },
    sessions: function (r) {
      if (!r || !idOf(r.id) || !idOf(r.subjectId) || !U.isKey(r.date)) return null;
      const min = Math.round(Number(r.minutes));
      if (!isFinite(min) || min < 1) return null;           // una sesión sin duración no es una sesión
      const now = Date.now();
      return {
        id: idOf(r.id),
        subjectId: idOf(r.subjectId),
        unitId: idOf(r.unitId) || null,
        date: r.date,
        time: U.isTime(r.time) ? r.time : '',
        minutes: Math.min(720, min),
        source: r.source === 'timer' ? 'timer' : 'manual',
        note: txt(r.note, 500).trim(),
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    },
    events: function (r) {
      if (!r || !idOf(r.id) || !U.isKey(r.date)) return null;
      const now = Date.now();
      const time = U.isTime(r.time) ? r.time : '';
      return {
        id: idOf(r.id),
        subjectId: idOf(r.subjectId) || null,
        kind: pick(r.kind, U.EVENT_KINDS, 'other'),
        title: txt(r.title, 200).trim(),
        date: r.date,
        time: time,
        endTime: time && U.isTime(r.endTime) && r.endTime > time ? r.endTime : '',
        place: txt(r.place, 160).trim(),
        notes: txt(r.notes, 2000),
        seriesId: idOf(r.seriesId) || null,
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    },
    /* Expediente: una asignatura aprobada. Con nota (0-10) o reconocida sin nota
       (cuenta en créditos, no en la media). */
    records: function (r) {
      const name = r && txt(r.name, 160).trim();
      if (!name || !idOf(r.id)) return null;
      const now = Date.now();
      const recognized = !!r.recognized;
      const grade = recognized ? null : numOrNull(r.grade, 0, 10);
      return {
        id: idOf(r.id),
        subjectId: idOf(r.subjectId) || null,
        name: name,
        code: txt(r.code, 40).trim(),
        credits: numOrNull(r.credits, 0, 60),
        grade: grade,
        recognized: recognized,
        honors: grade != null && grade >= 9 && !!r.honors,
        year: U.academicYear(r.year),
        semester: pick(r.semester, U.SEMESTERS, ''),
        level: pick(r.level, U.LEVELS, ''),
        type: pick(r.type, U.RECORD_TYPES, ''),
        call: pick(r.call, U.CALLS, ''),
        notes: txt(r.notes, 2000),
        createdAt: stamp(r.createdAt, now),
        updatedAt: stamp(r.updatedAt, now)
      };
    }
  };

  /** El cronómetro: marcas de tiempo, nunca un contador (sobrevive a recargas y suspensiones). */
  function cleanTimer(r) {
    if (!r || typeof r !== 'object' || !idOf(r.subjectId)) return null;
    const started = stamp(r.startedAt, 0);
    if (!started) return null;
    const pausedAt = stamp(r.pausedAt, 0);
    const p = r.pomo && typeof r.pomo === 'object' ? cleanPomodoro(r.pomo) : null;
    const paused = pausedAt && pausedAt >= started ? pausedAt : null;
    return {
      subjectId: idOf(r.subjectId),
      unitId: idOf(r.unitId) || null,
      startedAt: started,
      pausedAt: paused,
      pausedMs: Math.max(0, Number(r.pausedMs) || 0),
      // Por bloques (pomodoro): duraciones de cuando empezó y bloques ya terminados.
      pomo: p ? { work: p.work, rest: p.rest, longRest: p.longRest, blocks: Math.max(0, Math.round(Number(r.pomo.blocks) || 0)) } : null,
      breakUntil: paused ? stamp(r.breakUntil, 0) || null : null
    };
  }

  function cleanSettings(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const s = defaultSettings();
    s.name = txt(r.name, 60).trim();
    s.academicYear = txt(r.academicYear, 20).trim();
    s.degreeName = txt(r.degreeName, 120).trim();
    s.degreeCredits = numOrNull(r.degreeCredits, 1, 600);
    s.maxCalls = wholeOrNull(r.maxCalls, 1, 20);                   // convocatorias por asignatura en tu universidad
    s.creditsPerLevel = numOrNull(r.creditsPerLevel, 1, 120);      // créditos de cada curso de la carrera (60 si no se pone)
    // Plan de matrícula del curso que viene: asignaturas que piensas matricular.
    s.enrolPlan = Array.isArray(r.enrolPlan) ? r.enrolPlan.filter(function (x) { return x && idOf(x.id) && txt(x.name, 160).trim(); }).slice(0, 120).map(function (x) {
      return { id: idOf(x.id), plan: ['A', 'B', 'C'].indexOf(x.plan) > -1 ? x.plan : 'A', name: txt(x.name, 160).trim(), credits: numOrNull(x.credits, 0, 60), semester: pick(x.semester, U.SEMESTERS, ''),
        level: pick(x.level, U.LEVELS, ''), subjectId: idOf(x.subjectId) || null };
    }) : [];
    // Hasta tres planes (A, B, C) con nombre propio; el elegido es el que sale en el mapa.
    s.enrolPlanNames = {};
    const pn = r.enrolPlanNames && typeof r.enrolPlanNames === 'object' ? r.enrolPlanNames : {};
    ['A', 'B', 'C'].forEach(function (k) { const v = txt(pn[k], 40).trim(); if (v) s.enrolPlanNames[k] = v; });
    s.enrolPlanActive = ['A', 'B', 'C'].indexOf(r.enrolPlanActive) > -1 ? r.enrolPlanActive : 'A';
    // Notas de corte y requisitos (beca, máster, Erasmus…): media mínima y, si se pide, créditos mínimos.
    s.requirements = Array.isArray(r.requirements) ? r.requirements.filter(function (x) { return x && idOf(x.id) && txt(x.name, 120).trim(); }).slice(0, 12).map(function (x) {
      return { id: idOf(x.id), name: txt(x.name, 120).trim(), minAvg: numOrNull(x.minAvg, 0, 10), minCredits: numOrNull(x.minCredits, 0, 600),
        deadline: U.isKey(x.deadline) ? x.deadline : '', note: txt(x.note, 400) };
    }) : [];
    // Créditos que pide el plan de estudios de cada carácter (los que pongas; el resto, sin poner).
    s.creditsByType = {};
    const cbt = r.creditsByType && typeof r.creditsByType === 'object' ? r.creditsByType : {};
    U.RECORD_TYPES.forEach(function (t) { const v = t.id ? numOrNull(cbt[t.id], 0, 600) : null; if (v != null) s.creditsByType[t.id] = v; });
    // Plan de estudio: minutos libres de lunes a domingo (null = sin poner) y la estimación por tema.
    s.studyDays = Array.isArray(r.studyDays) && r.studyDays.length === 7
      ? r.studyDays.map(function (m) { return numOrNull(m, 0, 720) || 0; }) : null;
    s.topicMinutes = numOrNull(r.topicMinutes, 5, 1200);
    s.targetAverage = numOrNull(r.targetAverage, 5, 10);   // la media del expediente que quieres conseguir
    s.pomodoro = cleanPomodoro(r.pomodoro);
    s.look = cleanLook(r.look);
    s.tabbar = cleanTabbar(r.tabbar);
    s.dash = cleanDash(r.dash);
    // Filtro de la vista (este dispositivo): periodo y curso de la carrera.
    const sc = r.scope && typeof r.scope === 'object' ? r.scope : {};
    const cleanScope = function (x) { x = x && typeof x === 'object' ? x : {}; return { semester: pick(x.semester, U.SEMESTERS, ''), level: pick(x.level, U.LEVELS, '') }; };
    s.scope = cleanScope(sc);
    // El mismo filtro en todas las pantallas ('shared') o uno en cada una ('screen').
    s.scopeMode = r.scopeMode === 'screen' ? 'screen' : 'shared';
    s.scopes = {};
    const scs = r.scopes && typeof r.scopes === 'object' ? r.scopes : {};
    U.SCOPE_SCREENS.forEach(function (k) { if (scs[k]) s.scopes[k] = cleanScope(scs[k]); });
    // Cómo se ve cada lista (este dispositivo): tarjetas, lista, tabla o mapa.
    const vs = r.views && typeof r.views === 'object' ? r.views : {};
    s.views = {
      subjects: vs.subjects === 'table' ? 'table' : 'cards',
      assessments: vs.assessments === 'table' ? 'table' : 'list',
      transcript: ['table', 'map'].indexOf(vs.transcript) > -1 ? vs.transcript : 'list'
    };
    // Columnas elegidas en cada tabla (este dispositivo). Sin elegir, las de siempre.
    const tc = r.tableCols && typeof r.tableCols === 'object' ? r.tableCols : {};
    s.tableCols = {};
    ['subjects', 'assessments', 'transcript'].forEach(function (k) {
      if (Array.isArray(tc[k])) s.tableCols[k] = tc[k].filter(function (x) { return typeof x === 'string' && /^[a-z]{1,20}$/i.test(x); }).slice(0, 30);
    });
    s.seenVersion = txt(r.seenVersion, 20);
    s.theme = ['auto', 'light', 'dark', 'paper'].indexOf(r.theme) > -1 ? r.theme : 'auto';
    s.backupEveryDays = [0, 7, 14, 30].indexOf(r.backupEveryDays) > -1 ? r.backupEveryDays : 14;
    s.lastBackupAt = stamp(r.lastBackupAt, 0);
    s.pinnedFolds = Array.isArray(r.pinnedFolds)
      ? r.pinnedFolds.filter(function (x) { return typeof x === 'string'; }).slice(0, 20) : [];
    // Al combinar con otro dispositivo: cuándo cambió por última vez lo que se comparte (SHARED_SETTINGS).
    s.updatedAt = stamp(r.updatedAt, 0);
    s.lastSyncAt = stamp(r.lastSyncAt, 0);
    return s;
  }

  /* Lo que se lleva al combinar. El tema y el aspecto (color, letra, barra del
     móvil, inicio), lo plegado, las fechas de copia y la versión vista son de cada dispositivo. */
  const SHARED_SETTINGS = ['name', 'academicYear', 'degreeName', 'degreeCredits', 'maxCalls', 'creditsByType', 'creditsPerLevel', 'enrolPlan', 'enrolPlanNames', 'enrolPlanActive', 'requirements', 'studyDays', 'topicMinutes', 'backupEveryDays', 'targetAverage', 'pomodoro'];

  /* ── Registro de borrados ────────────────────────────────── */

  const DELETED_DAYS = 400, MAX_DELETED = 5000;

  function cleanDeleted(list) {
    const out = new Map();
    const min = Date.now() - DELETED_DAYS * 86400000;
    (Array.isArray(list) ? list : []).forEach(function (t) {
      if (!t || COLS.indexOf(t.col) < 0 || !idOf(t.id)) return;
      const at = stamp(t.at, 0);
      if (at < min) return;
      const k = t.col + ':' + t.id, o = out.get(k);
      if (!o || at > o.at) out.set(k, { col: t.col, id: idOf(t.id), at: at });
    });
    return out;
  }
  function deletedList(map) {
    const list = Array.from((map || state.deleted).values()).sort(function (a, b) { return b.at - a.at; });
    return list.slice(0, MAX_DELETED);
  }
  function persistDeleted() {
    write('meta', function (s) { s.meta.put({ key: 'deleted', value: deletedList() }); });
  }
  /** Apunta lo borrado: pares [colección, id]. */
  function tomb(pairs) {
    if (!pairs.length) return;
    const now = Date.now();
    pairs.forEach(function (x) { state.deleted.set(x[0] + ':' + x[1], { col: x[0], id: x[1], at: now }); });
    persistDeleted();
  }
  /** Deshacer un borrado: ya no cuenta como borrado. */
  function untomb(col, ids) {
    let n = 0;
    ids.forEach(function (id) { if (state.deleted.delete(col + ':' + id)) n++; });
    if (n) persistDeleted();
  }

  /**
   * Integridad entre colecciones. Lo que cuelga de una asignatura que no existe
   * se descarta; las referencias a temas inexistentes (o de otra asignatura) se sueltan.
   * Trabaja sobre el objeto que se le pase (el estado o uno temporal al importar).
   */
  function componentOk(subject, cid) {
    return !!subject && subject.evaluation.some(function (c) { return c.id === cid; });
  }

  function repair(st) {
    const removed = [], changed = [];
    CHILD_COLS.forEach(function (c) {
      st[c].forEach(function (r, id) {
        if (!st.subjects.has(r.subjectId)) { st[c].delete(id); removed.push([c, id]); }
      });
    });
    const unitOk = function (uid, sid) { const u = st.units.get(uid); return !!u && u.subjectId === sid; };
    UNIT_LINKED.forEach(function (c) {
      st[c].forEach(function (r) {
        if (r.unitId && !unitOk(r.unitId, r.subjectId)) { r.unitId = null; changed.push([c, r]); }
      });
    });
    st.assessments.forEach(function (a) {
      const ok = a.unitIds.filter(function (id) { return unitOk(id, a.subjectId); });
      if (ok.length !== a.unitIds.length) { a.unitIds = ok; changed.push(['assessments', a]); }
      // Un bloque que ya no está en el sistema de evaluación de su asignatura se suelta.
      if (a.componentId && !componentOk(st.subjects.get(a.subjectId), a.componentId)) { a.componentId = null; changed.push(['assessments', a]); }
    });
    // Un evento o una línea del expediente de una asignatura que ya no existe se queda, sin asignatura.
    LOOSE_COLS.forEach(function (c) {
      st[c].forEach(function (e) {
        if (e.subjectId && !st.subjects.has(e.subjectId)) { e.subjectId = null; changed.push([c, e]); }
      });
    });
    let timerFixed = false;
    if (st.timer && !st.subjects.has(st.timer.subjectId)) { st.timer = null; timerFixed = true; }
    else if (st.timer && st.timer.unitId && !unitOk(st.timer.unitId, st.timer.subjectId)) { st.timer.unitId = null; timerFixed = true; }
    return { removed: removed, changed: changed, timerFixed: timerFixed };
  }

  /* ── Eventos ─────────────────────────────────────────────── */

  function subscribe(fn) { listeners.add(fn); return function () { listeners.delete(fn); }; }
  function emit(type, detail) {
    listeners.forEach(function (fn) {
      try { fn(type, detail || {}); } catch (err) { console.error(err); }
    });
  }
  function changed(col, id) { emit('change', { col: col, id: id || null }); }

  /* ── Escritura ───────────────────────────────────────────── */

  /** Escribe en IndexedDB. Devuelve una promesa con true/false; si falla, avisa con 'write-error'. */
  function write(stores, fn) {
    if (!saving) return Promise.resolve(true);
    pending++;
    writes++;
    // Cada escritura deja su marca (meta «rev») en la misma transacción. Si la que había no es
    // la que conocía esta pestaña, otra ha escrito entre medias: hay que volver a leer.
    const mine = U.uid(), before = known;
    let found = null;
    known = mine;
    const names = [].concat(stores);
    return D.run(names.indexOf('meta') < 0 ? names.concat(['meta']) : names, function (s) {
      const r = s.meta.get('rev');
      r.onsuccess = function () { found = r.result ? r.result.value : null; };
      fn(s);
      s.meta.put({ key: 'rev', value: mine });
    }).then(function () {
      if (channel) channel.postMessage(mine);
      if (found !== before) pull(true);
      return true;
    }, function (err) {
      if (known === mine) known = before;
      console.error('Error al guardar', err);
      emit('write-error', { error: err });
      return false;
    }).then(function (ok) { pending--; return ok; });
  }

  function saveRaw(col, rec) {
    state[col].set(rec.id, rec);
    changed(col, rec.id);
    write(col, function (s) { s[col].put(rec); });
    return rec;
  }

  function nextOrder(list) {
    let max = -1;
    for (const r of list) if (r.order > max) max = r.order;
    return max + 1;
  }

  /* ── Carga ───────────────────────────────────────────────── */

  async function load() {
    try {
      await D.open();
    } catch (err) {
      // Navegación privada, almacenamiento bloqueado…: la app sigue, en memoria.
      console.warn('IndexedDB no disponible', err);
      saving = false;
      loadError = err;
      return { ok: false, error: err };
    }

    fill(await D.snapshot(COLS.concat(['meta']), 'files'));
    listenTabs();

    const fixes = repair(state);
    if (fixes.removed.length || fixes.changed.length) {
      write(CHILD_COLS.concat(LOOSE_COLS), function (st) {
        fixes.removed.forEach(function (x) { st[x[0]].delete(x[1]); });
        fixes.changed.forEach(function (x) { st[x[0]].put(x[1]); });
      });
    }
    if (fixes.timerFixed) persistTimer(true);
    return { ok: true };
  }

  /** Pone en memoria, saneado, lo leído de la base de datos. */
  function fill(snap) {
    COLS.forEach(function (c) {
      state[c].clear();
      snap[c].forEach(function (raw) {
        const r = CLEAN[c](raw);
        if (r) state[c].set(r.id, r);
      });
    });
    const metaOf = function (key) { const m = snap.meta.find(function (x) { return x && x.key === key; }); return m ? m.value : null; };
    state.settings = cleanSettings(metaOf('settings'));
    state.timer = cleanTimer(metaOf('timer'));
    state.deleted = cleanDeleted(metaOf('deleted'));
    state.fileIds = new Set(snap.files);
    known = metaOf('rev');
  }

  /* ── Otras pestañas ──────────────────────────────────────────
     Cada pestaña (o la app instalada y el navegador) tiene su copia en memoria. Al
     guardar, avisa a las demás y ellas vuelven a leer la base: así ninguna guarda
     encima con datos viejos. Si el aviso no llega (doble clic en el archivo, pestaña
     dormida), al volver a ella se compara la marca «rev». */

  let channel = null;
  let pulling = false, again = false;

  function listenTabs() {
    if (channel || typeof BroadcastChannel !== 'function') return;
    try {
      channel = new BroadcastChannel('universityOS');
      channel.onmessage = function () { pull(true); };
    } catch (e) { channel = null; }
  }

  /** Vuelve a leer la base y emite 'remote'. Sin force, solo si la marca ha cambiado. */
  async function pull(force) {
    if (!saving || !D.isOpen()) return false;
    if (pulling) { again = again || !!force; return false; }
    pulling = true;
    let done = false;
    try {
      if (!force) {
        const r = await D.get('meta', 'rev');
        if (!again && (r ? r.value : null) === known) return false;
      }
      do {
        again = false;
        const n = writes;
        const snap = await D.snapshot(COLS.concat(['meta']), 'files');
        if (n !== writes) { again = true; continue; }   // se ha guardado algo aquí mientras se leía
        fill(snap);
        repair(state);                                  // solo en memoria: la otra pestaña puede estar a medias
        done = true;
      } while (again);
    } catch (err) {
      console.warn('No se han podido leer los cambios de otra pestaña', err);
    } finally {
      pulling = false;
    }
    if (done) emit('remote');
    if (again) { again = false; pull(true); }
    return done;
  }
  /** Al volver a esta pestaña: ¿ha cambiado algo mientras tanto? */
  function checkTabs() { return pull(false); }

  /* ── Lectura ─────────────────────────────────────────────── */

  const values = function (col) { return Array.from(state[col].values()); };
  const bySubject = function (col, sid) {
    return sid ? values(col).filter(function (r) { return r.subjectId === sid; }) : values(col);
  };

  function subjects(opts) {
    const o = opts || {};
    return values('subjects')
      .filter(function (s) { return o.archived === undefined || s.archived === o.archived; })
      .sort(function (a, b) { return (a.order - b.order) || a.name.localeCompare(b.name, 'es'); });
  }
  function units(sid) {
    return bySubject('units', sid).sort(function (a, b) { return (a.order - b.order) || (a.createdAt - b.createdAt); });
  }
  function documents(sid) {
    return bySubject('documents', sid).sort(function (a, b) { return b.createdAt - a.createdAt; });
  }
  function notes(sid) {
    return bySubject('notes', sid).sort(function (a, b) { return (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt); });
  }
  /** Por fecha (las que no tienen fecha, al final), luego hora. */
  function assessments(sid) {
    return bySubject('assessments', sid).sort(function (a, b) {
      if (a.date !== b.date) return !a.date ? 1 : !b.date ? -1 : a.date < b.date ? -1 : 1;
      if (a.time !== b.time) return !a.time ? 1 : !b.time ? -1 : a.time < b.time ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
  }
  /** Las más recientes primero (día, hora y alta). */
  function sessions(sid) {
    return bySubject('sessions', sid).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (a.time !== b.time) return a.time < b.time ? 1 : -1;
      return b.createdAt - a.createdAt;
    });
  }
  /** Por fecha; dentro del día, primero los de todo el día y luego por hora. */
  function events() {
    return values('events').sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.time !== b.time) return a.time < b.time ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
  }
  const getter = function (col) { return function (id) { return (id && state[col].get(id)) || null; }; };

  function hasFile(fileId) { return !!fileId && state.fileIds.has(fileId); }

  /* ── Asignaturas ─────────────────────────────────────────── */

  function saveSubject(data) {
    const now = Date.now();
    const prev = data.id ? state.subjects.get(data.id) : null;
    const base = prev || { createdAt: now, order: nextOrder(state.subjects.values()) };
    const rec = CLEAN.subjects(Object.assign({}, base, data, { id: prev ? prev.id : U.uid(), updatedAt: now }));
    if (prev) rec.evaluation.forEach(function (c) {
      const old = prev.evaluation.find(function (x) { return x.id === c.id; });
      if (!old) return;
      c.log = old.log.slice();
      if (old.grade != null && old.grade !== c.grade) c.log = c.log.concat([{ g: old.grade, max: 10, at: now }]).slice(-12);
    });
    saveRaw('subjects', rec);
    // Bloques quitados del sistema de evaluación: sus evaluaciones se quedan, sin bloque.
    bySubject('assessments', rec.id).forEach(function (a) {
      if (a.componentId && !componentOk(rec, a.componentId)) saveRaw('assessments', Object.assign({}, a, { componentId: null, updatedAt: now }));
    });
    return rec;
  }

  /* ── Asistencia ──────────────────────────────────────────── */

  /** El límite de faltas de la asignatura (patch de { max, minPct, total, justifiedCount }). */
  function setAttendance(sid, patch) {
    const s = state.subjects.get(sid);
    if (!s) return null;
    return saveRaw('subjects', CLEAN.subjects(Object.assign({}, s, { attendance: Object.assign({}, s.attendance, patch), updatedAt: Date.now() })));
  }

  /**
   * Arrastrar una asignatura suspendida al curso siguiente. o: { year, grade, noShow,
   * blocks: [{ id, name, grade }] (las notas de cada bloque, ya calculadas), fresh, keep: [id de bloque] }.
   * Guarda el intento (nota, faltas y bloques). Con fresh: los bloques vuelven a estar sin nota
   * (salvo los de keep, que se quedan con la suya), las evaluaciones hechas dejan de contar
   * para la nota (siguen en la lista) y las faltas empiezan de cero.
   * Devuelve lo que había antes ({ subject, assessments }) para poder deshacer.
   */
  function carrySubject(sid, o) {
    const s = state.subjects.get(sid);
    if (!s) return null;
    o = o || {};
    const now = Date.now();
    const blocks = Array.isArray(o.blocks) ? o.blocks : [];
    const next = Object.assign({}, s, {
      attempts: s.attempts.concat([{ id: U.uid(), year: o.year, grade: o.grade, noShow: !!o.noShow, absences: s.absences.length, calls: o.calls, blocks: blocks, at: now }]),
      callsNow: null,                             // las de este curso quedan en el intento
      updatedAt: now
    });
    const before = { subject: s, assessments: [] };
    if (o.fresh) {
      const keep = new Set(o.keep || []);
      next.evaluation = s.evaluation.map(function (c) {
        const b = blocks.find(function (x) { return x.id === c.id; });
        const kept = keep.has(c.id) && b && b.grade != null;
        return Object.assign({}, c, { grade: kept ? b.grade : null, fixed: !!kept, kept: !!kept });
      });
      next.absences = [];
      bySubject('assessments', sid).forEach(function (a) {
        if (!a.componentId || a.status !== 'done') return;
        before.assessments.push(a);
        saveRaw('assessments', Object.assign({}, a, { componentId: null, updatedAt: now }));
      });
    }
    saveRaw('subjects', CLEAN.subjects(next));
    return before;
  }

  /** Apunta o cambia una falta. Con un id que no existe la crea con ese id (sirve para deshacer). */
  function saveAbsence(sid, data) {
    const s = state.subjects.get(sid);
    if (!s || !U.isKey(data.date)) return null;
    const now = Date.now();
    const list = s.absences.slice();
    const i = data.id ? list.findIndex(function (x) { return x.id === data.id; }) : -1;
    if (i < 0 && list.length >= MAX_ABSENCES) return null;
    const prev = i > -1 ? list[i] : { id: data.id || U.uid(), at: now };
    const a = Object.assign({}, prev, data, { id: prev.id });
    if (i > -1) list[i] = a; else list.push(a);
    const rec = saveRaw('subjects', CLEAN.subjects(Object.assign({}, s, { absences: list, updatedAt: now })));
    return rec.absences.find(function (x) { return x.id === a.id; }) || null;
  }

  /** Borra una falta. Devuelve la borrada, para deshacer con saveAbsence. */
  function deleteAbsence(sid, aid) {
    const s = state.subjects.get(sid);
    const a = s && s.absences.find(function (x) { return x.id === aid; });
    if (!a) return null;
    saveRaw('subjects', Object.assign({}, s, { absences: s.absences.filter(function (x) { return x.id !== aid; }), updatedAt: Date.now() }));
    return a;
  }

  /** Lo que se borraría con la asignatura: para la confirmación. */
  function footprint(sid) {
    const docs = bySubject('documents', sid);
    return {
      units: bySubject('units', sid).length,
      documents: docs.length,
      bytes: docs.reduce(function (n, d) { return n + (d.size || 0); }, 0),
      notes: bySubject('notes', sid).length,
      assessments: bySubject('assessments', sid).length,
      sessions: bySubject('sessions', sid).length,
      events: bySubject('events', sid).length
    };
  }

  /** Borra la asignatura con todo lo suyo (también sus eventos), en una sola transacción. */
  function deleteSubject(sid) {
    if (!state.subjects.has(sid)) return Promise.resolve(false);
    const cols = CHILD_COLS.concat(['events']);
    const kids = {};
    cols.forEach(function (c) { kids[c] = bySubject(c, sid).map(function (r) { return r.id; }); });
    const fileIds = bySubject('documents', sid).map(function (d) { return d.fileId; }).filter(Boolean);
    const stopTimer = !!state.timer && state.timer.subjectId === sid;

    // Su línea del expediente no se borra: se queda, sin asignatura.
    const recs = bySubject('records', sid).map(function (r) { return Object.assign({}, r, { subjectId: null }); });

    state.subjects.delete(sid);
    cols.forEach(function (c) { kids[c].forEach(function (id) { state[c].delete(id); }); });
    recs.forEach(function (r) { state.records.set(r.id, r); });
    fileIds.forEach(function (f) { state.fileIds.delete(f); memFiles.delete(f); });
    if (stopTimer) state.timer = null;
    tomb([['subjects', sid]].concat([].concat.apply([], cols.map(function (c) { return kids[c].map(function (id) { return [c, id]; }); }))));
    changed('subjects', sid);

    return write(['subjects', 'files', 'meta', 'records'].concat(cols), function (s) {
      s.subjects.delete(sid);
      cols.forEach(function (c) { kids[c].forEach(function (id) { s[c].delete(id); }); });
      recs.forEach(function (r) { s.records.put(r); });
      fileIds.forEach(function (f) { s.files.delete(f); });
      if (stopTimer) s.meta.put({ key: 'timer', value: null });
    });
  }

  /* ── Temas ───────────────────────────────────────────────── */

  function unitBelongs(unitId, sid) {
    const u = unitId && state.units.get(unitId);
    return !!u && u.subjectId === sid;
  }

  /** Crea varios temas de golpe (una línea = un tema), al final del temario. */
  function addUnits(sid, titles) {
    if (!state.subjects.has(sid)) return [];
    const now = Date.now();
    let next = nextOrder(units(sid));
    const recs = titles
      .map(function (t) { return String(t).replace(/^\s*(?:[-*•·]|\d+[.)-]?)\s+/, '').trim(); })
      .filter(Boolean)
      .map(function (t) {
        return CLEAN.units({ id: U.uid(), subjectId: sid, title: t, order: next++, status: 'pending', createdAt: now, updatedAt: now });
      });
    if (!recs.length) return [];
    recs.forEach(function (r) { state.units.set(r.id, r); });
    changed('units');
    write('units', function (s) { recs.forEach(function (r) { s.units.put(r); }); });
    return recs;
  }

  function saveUnit(data) {
    const prev = state.units.get(data.id);
    if (!prev) return null;
    const rec = CLEAN.units(Object.assign({}, prev, { title: data.title != null ? data.title : prev.title, tags: data.tags || prev.tags }, { updatedAt: Date.now() }));
    return saveRaw('units', rec);
  }

  /** El estado lo decide el usuario; se guarda cuándo cambió (el historial sirve para el repaso espaciado). */
  function setUnitStatus(id, status) {
    const u = state.units.get(id);
    if (!u || u.status === status || !U.byId(U.UNIT_STATUS, status)) return null;
    const now = Date.now();
    return saveRaw('units', Object.assign({}, u, {
      status: status, statusAt: now, updatedAt: now,
      history: u.history.concat([{ s: status, at: now }]).slice(-30)
    }));
  }

  /** Repaso hecho: queda en el historial aunque el tema ya estuviera «Repasado». */
  function reviewUnit(id) {
    const u = state.units.get(id);
    if (!u) return null;
    const now = Date.now();
    return saveRaw('units', Object.assign({}, u, {
      status: 'reviewed', statusAt: now, updatedAt: now,
      history: u.history.concat([{ s: 'reviewed', at: now }]).slice(-30)
    }));
  }

  /** Autoevaluación del usuario (1–5) o null para quitarla. Cada valor queda en su historial. */
  function setUnitConfidence(id, v) {
    const u = state.units.get(id);
    if (!u) return null;
    const now = Date.now();
    const n = v == null ? null : confOf(v);
    return saveRaw('units', CLEAN.units(Object.assign({}, u, {
      confidence: n, confidenceAt: n == null ? null : now, updatedAt: now,
      confidenceLog: n == null ? u.confidenceLog : u.confidenceLog.concat([{ v: n, at: now }])
    })));
  }

  /** Crea o cambia un error del tema. Con un id que no existe lo crea con ese id (sirve para deshacer). */
  function saveMistake(unitId, data) {
    const u = state.units.get(unitId);
    if (!u) return null;
    const now = Date.now();
    const list = u.mistakes.slice();
    const i = data.id ? list.findIndex(function (m) { return m.id === data.id; }) : -1;
    if (i < 0 && list.length >= MAX_MISTAKES) return null;
    const prev = i > -1 ? list[i] : { id: data.id || U.uid(), at: now, resolved: false };
    const m = Object.assign({}, prev, data, { id: prev.id });
    if (m.resolved && !prev.resolved) m.resolvedAt = now;
    if (i > -1) list[i] = m; else list.push(m);
    const rec = saveRaw('units', CLEAN.units(Object.assign({}, u, { mistakes: list, updatedAt: now })));
    return rec ? rec.mistakes.find(function (x) { return x.id === m.id; }) || null : null;
  }

  /** Borra un error. Devuelve el borrado, para deshacer con saveMistake. */
  function deleteMistake(unitId, mid) {
    const u = state.units.get(unitId);
    const m = u && u.mistakes.find(function (x) { return x.id === mid; });
    if (!m) return null;
    saveRaw('units', Object.assign({}, u, { mistakes: u.mistakes.filter(function (x) { return x.id !== mid; }), updatedAt: Date.now() }));
    return m;
  }

  function moveUnit(id, dir) {
    const u = state.units.get(id);
    if (!u) return;
    const list = units(u.subjectId);
    const i = list.findIndex(function (x) { return x.id === id; });
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    list.splice(j, 0, list.splice(i, 1)[0]);
    const recs = [];
    list.forEach(function (x, idx) {
      if (x.order !== idx) { const r = Object.assign({}, x, { order: idx }); state.units.set(r.id, r); recs.push(r); }
    });
    changed('units', id);
    write('units', function (s) { recs.forEach(function (r) { s.units.put(r); }); });
  }

  /** Borra un tema. Sus documentos, apuntes y sesiones se quedan, sin tema. Devuelve lo necesario para deshacer. */
  function deleteUnit(id) {
    const u = state.units.get(id);
    if (!u) return null;
    const snap = { unit: u, documents: [], notes: [], sessions: [], assessments: [] };
    const recs = [];
    UNIT_LINKED.forEach(function (c) {
      state[c].forEach(function (r) {
        if (r.unitId !== id) return;
        snap[c].push(r.id);
        const n = Object.assign({}, r, { unitId: null });
        state[c].set(n.id, n);
        recs.push([c, n]);
      });
    });
    state.assessments.forEach(function (a) {
      if (a.unitIds.indexOf(id) < 0) return;
      snap.assessments.push(a.id);
      const n = Object.assign({}, a, { unitIds: a.unitIds.filter(function (x) { return x !== id; }) });
      state.assessments.set(n.id, n);
      recs.push(['assessments', n]);
    });
    state.units.delete(id);
    tomb([['units', id]]);
    const timerUnit = !!state.timer && state.timer.unitId === id;
    if (timerUnit) state.timer = Object.assign({}, state.timer, { unitId: null });
    changed('units', id);
    write(['units', 'documents', 'notes', 'sessions', 'assessments', 'meta'], function (s) {
      s.units.delete(id);
      recs.forEach(function (x) { s[x[0]].put(x[1]); });
      if (timerUnit) s.meta.put({ key: 'timer', value: state.timer });
    });
    return snap;
  }

  function restoreUnit(snap) {
    if (!snap || !state.subjects.has(snap.unit.subjectId)) return;
    const u = snap.unit;
    const recs = [['units', u]];
    state.units.set(u.id, u);
    untomb('units', [u.id]);
    UNIT_LINKED.forEach(function (c) {
      (snap[c] || []).forEach(function (rid) {
        const r = state[c].get(rid);
        if (r && !r.unitId) { const n = Object.assign({}, r, { unitId: u.id }); state[c].set(rid, n); recs.push([c, n]); }
      });
    });
    snap.assessments.forEach(function (aid) {
      const a = state.assessments.get(aid);
      if (a && a.unitIds.indexOf(u.id) < 0) {
        const n = Object.assign({}, a, { unitIds: a.unitIds.concat([u.id]) });
        state.assessments.set(aid, n);
        recs.push(['assessments', n]);
      }
    });
    changed('units', u.id);
    write(['units', 'documents', 'notes', 'sessions', 'assessments'], function (s) {
      recs.forEach(function (x) { s[x[0]].put(x[1]); });
    });
  }

  /* ── Documentos ──────────────────────────────────────────── */

  /**
   * Guarda archivos subidos. A diferencia del resto, ESPERA a que IndexedDB
   * confirme antes de mostrarlos: así nunca se ve un documento que no se guardó.
   * Devuelve los documentos creados, o null si no se pudo guardar.
   */
  async function addDocuments(sid, files, opts) {
    const o = opts || {};
    if (!state.subjects.has(sid)) return null;
    const now = Date.now();
    const unitId = unitBelongs(o.unitId, sid) ? o.unitId : null;
    const items = Array.from(files).map(function (f) {
      return {
        file: f,
        doc: CLEAN.documents({
          id: U.uid(), subjectId: sid, unitId: unitId, name: f.name || 'archivo',
          category: o.category || U.guessCategory(f.name), mime: f.type || '', size: f.size || 0,
          fileId: U.uid(), createdAt: now, updatedAt: now
        })
      };
    });
    if (!items.length) return [];
    let ok = true;
    if (saving) {
      ok = await write(['documents', 'files'], function (s) {
        items.forEach(function (it) {
          s.files.put({ id: it.doc.fileId, blob: it.file });
          s.documents.put(it.doc);
        });
      });
    } else {
      items.forEach(function (it) { memFiles.set(it.doc.fileId, it.file); });
    }
    if (!ok) return null;
    items.forEach(function (it) { state.documents.set(it.doc.id, it.doc); state.fileIds.add(it.doc.fileId); });
    changed('documents');
    return items.map(function (it) { return it.doc; });
  }

  function updateDocument(id, patch) {
    const d = state.documents.get(id);
    if (!d) return null;
    const p = {};
    ['name', 'category', 'unitId'].forEach(function (k) { if (k in patch) p[k] = patch[k]; });
    const rec = CLEAN.documents(Object.assign({}, d, p, { updatedAt: Date.now() }));
    if (rec.unitId && !unitBelongs(rec.unitId, rec.subjectId)) rec.unitId = null;
    return saveRaw('documents', rec);
  }

  /** Sustituye el contenido de un documento (nueva versión, o volver a subirlo en otro dispositivo). */
  async function replaceFile(id, file) {
    const d = state.documents.get(id);
    if (!d || !file) return false;
    const fileId = d.fileId || U.uid();
    const rec = CLEAN.documents(Object.assign({}, d, { fileId: fileId, mime: file.type || d.mime, size: file.size, updatedAt: Date.now() }));
    let ok = true;
    texts.delete(fileId);                  // el texto sacado era del archivo anterior
    if (saving) {
      ok = await write(['documents', 'files', 'texts'], function (s) {
        s.files.put({ id: fileId, blob: file });
        s.documents.put(rec);
        s.texts.delete(fileId);
      });
    } else {
      memFiles.set(fileId, file);
    }
    if (!ok) return false;
    state.documents.set(id, rec);
    state.fileIds.add(fileId);
    changed('documents', id);
    return true;
  }

  function getFile(fileId) {
    if (!fileId) return Promise.resolve(null);
    if (!saving) return Promise.resolve(memFiles.get(fileId) || null);
    return D.get('files', fileId).then(function (r) { return r && r.blob ? r.blob : null; });
  }

  function deleteDocument(id) {
    const d = state.documents.get(id);
    if (!d) return Promise.resolve(false);
    state.documents.delete(id);
    if (d.fileId) { state.fileIds.delete(d.fileId); memFiles.delete(d.fileId); texts.delete(d.fileId); }
    tomb([['documents', id]]);
    changed('documents', id);
    return write(['documents', 'files', 'texts'], function (s) {
      s.documents.delete(id);
      if (d.fileId) { s.files.delete(d.fileId); s.texts.delete(d.fileId); }
    });
  }

  /* ── Apuntes ─────────────────────────────────────────────── */

  function saveNote(data) {
    const now = Date.now();
    const prev = data.id ? state.notes.get(data.id) : null;
    const base = prev || { createdAt: now };
    const rec = CLEAN.notes(Object.assign({}, base, data, { id: prev ? prev.id : (data.id || U.uid()), updatedAt: now }));
    if (!rec || !state.subjects.has(rec.subjectId)) return null;
    if (rec.unitId && !unitBelongs(rec.unitId, rec.subjectId)) rec.unitId = null;
    return saveRaw('notes', rec);
  }

  function deleteNote(id) {
    const n = state.notes.get(id);
    if (!n) return null;
    state.notes.delete(id);
    tomb([['notes', id]]);
    changed('notes', id);
    write('notes', function (s) { s.notes.delete(id); });
    return n;
  }

  /* ── Evaluaciones ────────────────────────────────────────── */

  function saveAssessment(data) {
    const now = Date.now();
    const prev = data.id ? state.assessments.get(data.id) : null;
    const base = prev || { createdAt: now };
    const rec = CLEAN.assessments(Object.assign({}, base, data, { id: prev ? prev.id : U.uid(), updatedAt: now }));
    if (!rec || !state.subjects.has(rec.subjectId)) return null;
    if (prev) {
      rec.gradeLog = prev.gradeLog.slice();
      if (prev.grade != null && (prev.grade !== rec.grade || prev.maxGrade !== rec.maxGrade)) rec.gradeLog = rec.gradeLog.concat([{ g: prev.grade, max: prev.maxGrade, at: now }]).slice(-12);
    }
    rec.unitIds = rec.unitIds.filter(function (u) { return unitBelongs(u, rec.subjectId); });
    if (rec.componentId && !componentOk(state.subjects.get(rec.subjectId), rec.componentId)) rec.componentId = null;
    return saveRaw('assessments', rec);
  }

  function setAssessmentStatus(id, status) {
    const a = state.assessments.get(id);
    if (!a) return null;
    return saveRaw('assessments', Object.assign({}, a, { status: status === 'done' ? 'done' : 'pending', updatedAt: Date.now() }));
  }

  function deleteAssessment(id) {
    const a = state.assessments.get(id);
    if (!a) return null;
    state.assessments.delete(id);
    tomb([['assessments', id]]);
    changed('assessments', id);
    write('assessments', function (s) { s.assessments.delete(id); });
    return a;
  }

  /* ── Sesiones de estudio ─────────────────────────────────── */

  function saveSession(data) {
    const now = Date.now();
    const prev = data.id ? state.sessions.get(data.id) : null;
    const base = prev || { createdAt: now, source: 'manual' };
    const rec = CLEAN.sessions(Object.assign({}, base, data, { id: prev ? prev.id : U.uid(), updatedAt: now }));
    if (!rec || !state.subjects.has(rec.subjectId)) return null;
    if (rec.unitId && !unitBelongs(rec.unitId, rec.subjectId)) rec.unitId = null;
    return saveRaw('sessions', rec);
  }

  /* ── Eventos del calendario ──────────────────────────────── */

  function cleanEvent(data) {
    const rec = CLEAN.events(data);
    if (rec && rec.subjectId && !state.subjects.has(rec.subjectId)) rec.subjectId = null;
    return rec;
  }

  function saveEvent(data) {
    const now = Date.now();
    const prev = data.id ? state.events.get(data.id) : null;
    const base = prev || { createdAt: now };
    const rec = cleanEvent(Object.assign({}, base, data, { id: prev ? prev.id : U.uid(), updatedAt: now }));
    return rec ? saveRaw('events', rec) : null;
  }

  /** Crea el evento y sus repeticiones semanales hasta `until` (incluido), como una serie.
      skip: días (Set de claves) que se saltan, como los no lectivos. */
  function addEventSeries(data, until, skip) {
    if (!U.isKey(data.date) || !U.isKey(until) || until < data.date) return [];
    const now = Date.now();
    const seriesId = U.uid();
    const recs = [];
    for (let d = data.date, n = 0; d <= until && n < MAX_SERIES; d = U.addDays(d, 7), n++) {
      if (skip && skip.has(d)) continue;
      const r = cleanEvent(Object.assign({}, data, { id: U.uid(), date: d, seriesId: seriesId, createdAt: now, updatedAt: now }));
      if (r) recs.push(r);
    }
    recs.forEach(function (r) { state.events.set(r.id, r); });
    changed('events');
    write('events', function (s) { recs.forEach(function (r) { s.events.put(r); }); });
    return recs;
  }

  /* ── Expediente ──────────────────────────────────────────── */

  /** Por curso (el más reciente primero; sin curso, al final) y nombre. */
  function records() {
    return values('records').sort(function (a, b) {
      if (a.year !== b.year) return !a.year ? 1 : !b.year ? -1 : a.year < b.year ? 1 : -1;
      return a.name.localeCompare(b.name, 'es');
    });
  }
  function recordOf(sid) { return sid ? values('records').find(function (r) { return r.subjectId === sid; }) || null : null; }

  function cleanRecord(data) {
    const rec = CLEAN.records(data);
    if (rec && rec.subjectId && !state.subjects.has(rec.subjectId)) rec.subjectId = null;
    return rec;
  }

  function saveRecord(data) {
    const now = Date.now();
    const prev = data.id ? state.records.get(data.id) : null;
    const rec = cleanRecord(Object.assign({}, prev || { createdAt: now }, data, { id: prev ? prev.id : U.uid(), updatedAt: now }));
    return rec ? saveRaw('records', rec) : null;
  }

  /** Alta de varias de golpe (pegadas del expediente de la universidad), en una transacción. */
  function addRecords(list) {
    const now = Date.now();
    const recs = list.map(function (d) { return cleanRecord(Object.assign({}, d, { id: U.uid(), createdAt: now, updatedAt: now })); }).filter(Boolean);
    if (!recs.length) return [];
    recs.forEach(function (r) { state.records.set(r.id, r); });
    changed('records');
    write('records', function (s) { recs.forEach(function (r) { s.records.put(r); }); });
    return recs;
  }

  /* ── Borrar y deshacer (genérico) ────────────────────────── */

  /** Borra varios registros de una colección sin hijos. Devuelve los borrados (para deshacer). */
  function deleteMany(col, ids) {
    if (['sessions', 'events', 'notes', 'assessments', 'records'].indexOf(col) < 0) return [];
    const recs = ids.map(function (id) { return state[col].get(id); }).filter(Boolean);
    if (!recs.length) return [];
    recs.forEach(function (r) { state[col].delete(r.id); });
    tomb(recs.map(function (r) { return [col, r.id]; }));
    changed(col);
    write(col, function (s) { recs.forEach(function (r) { s[col].delete(r.id); }); });
    return recs;
  }
  function deleteSession(id) { return deleteMany('sessions', [id])[0] || null; }
  function deleteEvent(id) { return deleteMany('events', [id])[0] || null; }

  /** Deshacer: vuelve a poner registros borrados (los que aún tienen dónde volver). */
  function restoreMany(col, recs) {
    if (COLS.indexOf(col) < 0 || !recs || !recs.length) return;
    const ok = recs.map(function (rec) {
      if (col === 'subjects') return rec;
      if (LOOSE_COLS.indexOf(col) > -1) return rec.subjectId && !state.subjects.has(rec.subjectId) ? Object.assign({}, rec, { subjectId: null }) : rec;
      if (!state.subjects.has(rec.subjectId)) return null;
      if (rec.unitId && !unitBelongs(rec.unitId, rec.subjectId)) return Object.assign({}, rec, { unitId: null });
      return rec;
    }).filter(Boolean);
    if (!ok.length) return;
    ok.forEach(function (r) { state[col].set(r.id, r); });
    untomb(col, ok.map(function (r) { return r.id; }));
    changed(col);
    write(col, function (s) { ok.forEach(function (r) { s[col].put(r); }); });
  }
  function restore(col, rec) { restoreMany(col, [rec]); }

  /* ── Cronómetro ──────────────────────────────────────────── */

  function persistTimer(silent) {
    if (!silent) changed('timer');
    write('meta', function (s) { s.meta.put({ key: 'timer', value: state.timer }); });
  }

  /** Empieza a contar. Solo hay un cronómetro: si ya hay uno, devuelve null. */
  function startTimer(sid, unitId) {
    if (state.timer || !state.subjects.has(sid)) return null;
    const p = state.settings.pomodoro;
    state.timer = {
      subjectId: sid, unitId: unitBelongs(unitId, sid) ? unitId : null, startedAt: Date.now(), pausedAt: null, pausedMs: 0,
      pomo: p.on ? { work: p.work, rest: p.rest, longRest: p.longRest, blocks: 0 } : null, breakUntil: null
    };
    persistTimer();
    return state.timer;
  }

  /**
   * Por bloques: si el bloque en curso ya ha terminado, para el cronómetro en el
   * momento exacto en que terminó (aunque la app estuviera cerrada: no cuenta de
   * más) y empieza el descanso. Devuelve { n, at, rest, long } o null.
   */
  function endTimerBlock(now) {
    const t = state.timer;
    if (!t || !t.pomo || t.pausedAt) return null;
    const n = t.pomo.blocks + 1;
    const blockMs = t.pomo.work * 60000;
    if (timerElapsed(t, now) < n * blockMs) return null;
    const at = t.startedAt + t.pausedMs + n * blockMs;
    const long = t.pomo.longRest > 0 && n % 4 === 0;
    const rest = long ? t.pomo.longRest : t.pomo.rest;
    state.timer = Object.assign({}, t, { pausedAt: at, breakUntil: at + rest * 60000, pomo: Object.assign({}, t.pomo, { blocks: n }) });
    persistTimer();
    return { n: n, at: at, rest: rest, long: long };
  }
  function pauseTimer() {
    const t = state.timer;
    if (!t || t.pausedAt) return;
    state.timer = Object.assign({}, t, { pausedAt: Date.now() });
    persistTimer();
  }
  function resumeTimer() {
    const t = state.timer;
    if (!t || !t.pausedAt) return;
    state.timer = Object.assign({}, t, { pausedMs: t.pausedMs + Math.max(0, Date.now() - t.pausedAt), pausedAt: null, breakUntil: null });
    persistTimer();
  }
  /** Cambia la asignatura o el tema del cronómetro en marcha. */
  function setTimerTarget(sid, unitId) {
    const t = state.timer;
    if (!t || !state.subjects.has(sid)) return;
    state.timer = Object.assign({}, t, { subjectId: sid, unitId: unitBelongs(unitId, sid) ? unitId : null });
    persistTimer();
  }
  function clearTimer() {
    if (!state.timer) return;
    state.timer = null;
    persistTimer();
  }
  /** Tiempo contado (sin las pausas), en milisegundos. */
  function timerElapsed(t, now) {
    t = t || state.timer;
    if (!t) return 0;
    return Math.max(0, (t.pausedAt || now || Date.now()) - t.startedAt - t.pausedMs);
  }

  /* ── Ajustes ─────────────────────────────────────────────── */

  function updateSettings(patch) {
    const prev = state.settings;
    const next = cleanSettings(Object.assign({}, prev, patch));
    // Solo cuenta como cambio para el otro dispositivo si cambia algo que se comparte.
    if (SHARED_SETTINGS.some(function (k) { return JSON.stringify(next[k]) !== JSON.stringify(prev[k]); })) next.updatedAt = Date.now();
    state.settings = next;
    changed('settings');
    write('meta', function (s) { s.meta.put({ key: 'settings', value: state.settings }); });
    return state.settings;
  }

  /* ── Copias de seguridad ─────────────────────────────────── */

  function exportData() {
    const data = {};
    COLS.forEach(function (c) { data[c] = values(c); });
    data.settings = state.settings;
    return {
      kind: BACKUP_KIND,
      schema: SCHEMA,
      app: U.VERSION,
      exportedAt: new Date().toISOString(),
      note: 'Copia de University OS: asignaturas (con su sistema de evaluación), temas, apuntes, evaluaciones y trabajos, sesiones de estudio, eventos, expediente, ajustes ' +
        'y la lista de documentos. El contenido de los documentos solo va en la copia completa (.zip).',
      data: data,
      // Lo borrado (colección, id, cuándo): al combinar en otro dispositivo, se borra allí también.
      deleted: deletedList()
    };
  }

  /** Valida y sanea una copia. Lanza un Error con un mensaje para el usuario si no sirve. */
  function parseBackup(text) {
    let obj;
    try { obj = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) {
      throw new Error('El archivo no es una copia válida: no se puede leer.');
    }
    if (!obj || obj.kind !== BACKUP_KIND || !obj.data || typeof obj.data !== 'object') {
      throw new Error('El archivo no es una copia de University OS.');
    }
    if (Number(obj.schema) > SCHEMA) {
      throw new Error('La copia es de una versión más nueva de la app. Actualízala antes de importar.');
    }
    const st = emptyState();
    COLS.forEach(function (c) {
      (Array.isArray(obj.data[c]) ? obj.data[c] : []).forEach(function (raw) {
        const r = CLEAN[c](raw);
        if (r) st[c].set(r.id, r);
      });
    });
    st.settings = cleanSettings(obj.data.settings);
    repair(st);
    const counts = {};
    COLS.forEach(function (c) { counts[c] = st[c].size; });
    // Copia completa (.zip): dónde está el contenido de cada documento dentro del .zip.
    const files = {};
    if (obj.files && typeof obj.files === 'object') {
      Object.keys(obj.files).forEach(function (fid) {
        if (idOf(fid) && typeof obj.files[fid] === 'string' && obj.files[fid].length < 600) files[fid] = obj.files[fid];
      });
    }
    return { state: st, counts: counts, exportedAt: obj.exportedAt || '', files: files, deleted: cleanDeleted(obj.deleted) };
  }

  /**
   * Reemplaza todos los datos por los de la copia, en una transacción.
   * Los archivos no se tocan: los documentos cuyo archivo ya está en este
   * navegador siguen abriéndose; los demás se marcan como no disponibles.
   */
  async function importData(parsed) {
    return replaceAll(parsed.state, parsed.deleted || new Map(), null);
  }

  /** Escribe un estado entero (importar o combinar) en una transacción y lo pone en memoria. */
  async function replaceAll(st, deleted, timer) {
    const ok = await write(COLS.concat(['meta']), function (s) {
      COLS.forEach(function (c) {
        s[c].clear();
        st[c].forEach(function (r) { s[c].put(r); });
      });
      s.meta.put({ key: 'settings', value: st.settings });
      s.meta.put({ key: 'timer', value: timer });
      s.meta.put({ key: 'deleted', value: deletedList(deleted) });
    });
    if (!ok) return false;
    COLS.forEach(function (c) { state[c] = st[c]; });
    state.settings = st.settings;
    state.timer = timer;
    state.deleted = deleted;
    changed('all');
    return true;
  }

  /**
   * Combina una copia de otro dispositivo con lo de este, sin reemplazar nada:
   * - de cada registro (por su id) se queda la versión cambiada más tarde;
   * - lo borrado en cualquiera de los dos se borra, salvo que se cambiara después;
   * - una asignatura borrada vuelve si en el otro se le añadió algo después;
   * - ajustes compartidos: los cambiados más tarde. El cronómetro y los archivos son de cada dispositivo.
   * Sin escribir nada: devuelve el estado resultante y qué cambia.
   */
  function planMerge(parsed) {
    const R = parsed.state;
    const del = new Map(state.deleted);
    (parsed.deleted || new Map()).forEach(function (t, k) { const o = del.get(k); if (!o || t.at > o.at) del.set(k, t); });
    const st = emptyState();
    const fromOther = new Set();            // 'col:id' que gana la versión de la copia
    const dropped = new Map();              // asignaturas quitadas por un borrado: id → versión
    COLS.forEach(function (c) {
      const ids = new Set(Array.from(state[c].keys()).concat(Array.from(R[c].keys())));
      ids.forEach(function (id) {
        const a = state[c].get(id), b = R[c].get(id);
        const pick = !a ? b : !b ? a : (b.updatedAt > a.updatedAt ? b : a);
        const t = del.get(c + ':' + id);
        if (t && t.at >= pick.updatedAt) { if (c === 'subjects') dropped.set(id, pick); return; }
        if (pick !== a) fromOther.add(c + ':' + id);
        st[c].set(id, Object.assign({}, pick));   // copia: repair() no toca lo que hay en memoria
      });
    });
    dropped.forEach(function (sub, sid) {
      const t = del.get('subjects:' + sid);
      const newer = CHILD_COLS.some(function (c) {
        return Array.from(st[c].values()).some(function (r) { return r.subjectId === sid && r.updatedAt > t.at; });
      });
      if (!newer) return;
      st.subjects.set(sid, Object.assign({}, sub));
      del.delete('subjects:' + sid);
      if (!state.subjects.has(sid)) fromOther.add('subjects:' + sid);
    });
    // Ajustes: los de aquí, con lo compartido de la copia si se cambió más tarde.
    st.settings = Object.assign({}, state.settings);
    const other = R.settings;
    const takeSettings = other.updatedAt > state.settings.updatedAt;
    if (takeSettings) SHARED_SETTINGS.forEach(function (k) { st.settings[k] = other[k]; });
    if (takeSettings) st.settings.updatedAt = other.updatedAt;
    st.timer = state.timer ? Object.assign({}, state.timer) : null;
    repair(st);

    const stats = { added: 0, updated: 0, removed: 0, byCol: {} };
    COLS.forEach(function (c) {
      const s = { added: 0, updated: 0, removed: 0 };
      st[c].forEach(function (r, id) {
        if (!state[c].has(id)) s.added++;
        else if (fromOther.has(c + ':' + id) && JSON.stringify(r) !== JSON.stringify(state[c].get(id))) s.updated++;
      });
      state[c].forEach(function (r, id) { if (!st[c].has(id)) s.removed++; });
      stats.byCol[c] = s;
      stats.added += s.added; stats.updated += s.updated; stats.removed += s.removed;
    });
    stats.settings = takeSettings && SHARED_SETTINGS.some(function (k) { return JSON.stringify(other[k]) !== JSON.stringify(state.settings[k]); });
    return { state: st, deleted: del, stats: stats };
  }

  /** Aplica la combinación (recalculada ahora, por si algo cambió mientras se confirmaba). */
  async function mergeData(parsed) {
    const plan = planMerge(parsed);
    plan.state.settings.lastSyncAt = Date.now();
    const ok = await replaceAll(plan.state, plan.deleted, plan.state.timer);
    return ok ? plan.stats : null;
  }

  /**
   * Guarda el contenido de documentos que ya existen (copia completa .zip).
   * Uno por transacción: si falta espacio a mitad, lo guardado hasta ahí se queda.
   * items: [{ fileId, blob }]. Devuelve cuántos se guardaron.
   */
  async function putFiles(items, onProgress) {
    let done = 0;
    for (const it of items) {
      if (!it || !it.fileId || !it.blob) continue;
      if (saving) {
        const ok = await write('files', function (s) { s.files.put({ id: it.fileId, blob: it.blob }); });
        if (!ok) break;
      } else memFiles.set(it.fileId, it.blob);
      state.fileIds.add(it.fileId);
      done++;
      if (onProgress) onProgress(done, items.length);
    }
    if (done) changed('documents');
    return done;
  }

  /** Borra todo: datos, archivos, el texto sacado de ellos y los ajustes. */
  async function wipeAll() {
    const all = COLS.concat(['files', 'meta', 'texts']);
    const ok = await write(all, function (s) {
      all.forEach(function (c) { s[c].clear(); });
    });
    if (!ok) return false;
    const fresh = emptyState();
    Object.keys(fresh).forEach(function (k) { state[k] = fresh[k]; });
    memFiles.clear();
    texts.clear();
    changed('all');
    return true;
  }

  /* ── Texto de los documentos (para buscar dentro) ────────── */
  /* Lo saca UOS.extract. Es una caché: no va en las copias y se rehace desde el
     archivo. Clave = fileId. Se carga aparte, sin retrasar el arranque. */

  let textsReady = null;
  function loadTexts() {
    if (!saving) return Promise.resolve();
    if (!textsReady) {
      textsReady = D.getAll('texts').then(function (list) {
        (list || []).forEach(function (t) { if (t && t.id && !texts.has(t.id)) texts.set(t.id, t); });
      }, function (err) { console.warn('No se ha podido leer el texto de los documentos', err); textsReady = null; });
    }
    return textsReady;
  }
  function textOf(fileId) { return fileId ? texts.get(fileId) || null : null; }

  function saveText(rec) {
    texts.set(rec.id, rec);
    emit('texts', { id: rec.id });
    if (!saving) return Promise.resolve(true);
    return D.run('texts', function (s) { s.texts.put(rec); }).then(function () { return true; }, function (err) {
      console.warn('No se ha podido guardar el texto de un documento', err);
      return false;
    });
  }

  /** Quita el texto de archivos que ya no son de ningún documento (tras borrar, importar o combinar). */
  function pruneTexts() {
    const used = new Set(values('documents').map(function (d) { return d.fileId; }));
    const gone = Array.from(texts.keys()).filter(function (k) { return !used.has(k); });
    if (!gone.length) return Promise.resolve();
    gone.forEach(function (k) { texts.delete(k); });
    if (!saving) return Promise.resolve();
    return D.run('texts', function (s) { gone.forEach(function (k) { s.texts.delete(k); }); }).catch(function (err) { console.warn(err); });
  }

  /** Archivos guardados que ya no pertenecen a ningún documento (p. ej. tras importar una copia antigua). */
  async function orphanFiles() {
    if (!saving) return { ids: [], bytes: 0 };
    const keys = await D.getAllKeys('files');
    const used = new Set(values('documents').map(function (d) { return d.fileId; }));
    const ids = keys.filter(function (k) { return !used.has(k); });
    let bytes = 0;
    for (const id of ids) {
      const r = await D.get('files', id);
      bytes += r && r.blob ? r.blob.size : 0;
    }
    return { ids: ids, bytes: bytes };
  }

  function purgeFiles(ids) {
    const used = new Set(values('documents').map(function (d) { return d.fileId; }));
    const safe = ids.filter(function (id) { return !used.has(id); });
    safe.forEach(function (id) { state.fileIds.delete(id); });
    return write('files', function (s) { safe.forEach(function (id) { s.files.delete(id); }); });
  }

  /**
   * Diagnóstico: lee lo que hay guardado de verdad en IndexedDB y lo compara con lo que
   * tiene la app en memoria. Solo lee: no cambia ni borra nada.
   */
  async function diagnose() {
    const out = { rows: [], problems: [], bytes: 0 };
    const problem = function (level, text) { out.problems.push({ level: level, text: text }); };
    if (!saving) { problem('error', 'Este navegador no deja guardar datos: lo que hagas se pierde al cerrar.'); return out; }
    const sizeOf = function (x) { return new Blob([JSON.stringify(x)]).size; };
    const raw = {};
    for (const c of COLS) {
      raw[c] = await D.getAll(c);
      const bytes = raw[c].length ? sizeOf(raw[c]) : 0;
      out.bytes += bytes;
      const bad = raw[c].filter(function (r) { return !CLEAN[c](r); }).length;
      out.rows.push({ col: c, n: raw[c].length, bytes: bytes, bad: bad });
      if (bad) problem('error', bad + ' en «' + c + '» no se ' + (bad === 1 ? 'puede' : 'pueden') + ' leer (falta algún dato imprescindible) y la app no ' + (bad === 1 ? 'lo' : 'los') + ' enseña.');
      else if (raw[c].length !== state[c].size) problem('error', 'En «' + c + '» hay ' + raw[c].length + ' guardados y ' + state[c].size + ' a la vista. Cierra la app del todo, ábrela y repite el diagnóstico.');
    }
    const ids = {};
    COLS.forEach(function (c) { ids[c] = new Set(raw[c].map(function (r) { return r && r.id; })); });
    // Referencias a algo que ya no existe.
    CHILD_COLS.forEach(function (c) {
      const lost = raw[c].filter(function (r) { return CLEAN[c](r) && !ids.subjects.has(r.subjectId); }).length;
      if (lost) problem('error', lost + ' en «' + c + '» ' + (lost === 1 ? 'apunta' : 'apuntan') + ' a una asignatura que ya no existe.');
      const unit = raw[c].filter(function (r) { return CLEAN[c](r) && r.unitId && !ids.units.has(r.unitId); }).length;
      if (unit) problem('warn', unit + ' en «' + c + '» ' + (unit === 1 ? 'apunta' : 'apuntan') + ' a un tema que ya no existe.');
    });
    // Contenido de los documentos.
    const keys = new Set(await D.getAllKeys('files'));
    let fileBytes = 0, broken = 0;
    for (const k of keys) {
      const f = await D.get('files', k);
      if (f && f.blob && f.blob.size) fileBytes += f.blob.size; else broken++;
    }
    out.rows.push({ col: 'files', n: keys.size, bytes: fileBytes, bad: broken });
    out.bytes += fileBytes;
    const missing = raw.documents.filter(function (d) { return d && !keys.has(d.fileId); }).length;
    if (broken) problem('error', broken + (broken === 1 ? ' archivo guardado está vacío o dañado' : ' archivos guardados están vacíos o dañados') + ': vuelve a subirlo desde su documento.');
    if (missing) problem('warn', missing + (missing === 1 ? ' documento está' : ' documentos están') + ' en la lista sin su archivo en este dispositivo.');
    const used = new Set(raw.documents.map(function (d) { return d && d.fileId; }));
    const orphans = Array.from(keys).filter(function (k) { return !used.has(k); }).length;
    if (orphans) problem('info', orphans + (orphans === 1 ? ' archivo ocupa' : ' archivos ocupan') + ' espacio sin pertenecer a ningún documento: puedes borrarlo con «Buscar archivos sin usar».');
    // La copia de seguridad tiene que poder leerse entera.
    try {
      const back = parseBackup(JSON.stringify(exportData()));
      const diff = COLS.filter(function (c) { return back.counts[c] !== state[c].size; });
      if (diff.length) problem('error', 'Una copia hecha ahora no recuperaría todo (' + diff.join(', ') + ').');
      out.backupOk = !diff.length;
    } catch (err) { out.backupOk = false; problem('error', 'Ahora mismo no se puede hacer una copia que se pueda leer: ' + err.message); }
    return out;
  }

  function counts() {
    const c = {};
    COLS.forEach(function (k) { c[k] = state[k].size; });
    c.bytes = values('documents').reduce(function (n, d) { return n + (d.size || 0); }, 0);
    c.minutes = values('sessions').reduce(function (n, x) { return n + x.minutes; }, 0);
    return c;
  }

  return {
    load, subscribe, checkTabs,
    canSave: function () { return saving; },
    loadError: function () { return loadError; },
    pendingWrites: function () { return pending; },
    // lectura
    settings: function () { return state.settings; },
    subjects, subject: getter('subjects'),
    units, unit: getter('units'),
    documents, document: getter('documents'),
    notes, note: getter('notes'),
    assessments, assessment: getter('assessments'),
    sessions, session: getter('sessions'),
    events, event: getter('events'),
    records, record: getter('records'), recordOf,
    timer: function () { return state.timer; }, timerElapsed,
    hasFile, counts, footprint,
    // escritura
    saveSubject, deleteSubject,
    addUnits, saveUnit, setUnitStatus, reviewUnit, setUnitConfidence, saveMistake, deleteMistake, moveUnit, deleteUnit, restoreUnit,
    addDocuments, updateDocument, replaceFile, getFile, deleteDocument,
    saveNote, deleteNote,
    saveAssessment, setAssessmentStatus, deleteAssessment,
    saveSession, deleteSession,
    saveEvent, addEventSeries, deleteEvent, deleteMany,
    saveRecord, addRecords,
    startTimer, pauseTimer, resumeTimer, endTimerBlock, setTimerTarget, clearTimer,
    setAttendance, saveAbsence, deleteAbsence, carrySubject,
    restore, restoreMany, updateSettings,
    // copias y mantenimiento
    exportData, parseBackup, importData, planMerge, mergeData, putFiles, wipeAll, orphanFiles, purgeFiles, diagnose,
    // texto de los documentos (caché para buscar)
    loadTexts, textOf, saveText, pruneTexts
  };
})();
