/* University OS — el estado de la app.
   Es la ÚNICA capa que escribe datos. Carga todos los metadatos a memoria (son
   pequeños), los sanea, mantiene la integridad entre colecciones y avisa con
   eventos. Los archivos (blobs) se leen solo cuando hacen falta.
   No toca el DOM. */
UOS.store = (function () {
  'use strict';

  const U = UOS.utils;
  const D = UOS.db;

  // Esquema de las copias exportadas (2: sesiones y eventos; 3: sistema de evaluación y trabajos).
  // Sube aunque la base de datos no cambie: así una app anterior rechaza la copia
  // en vez de importarla perdiendo los campos nuevos.
  const SCHEMA = 3;
  const MAX_COMPONENTS = 20;              // bloques del sistema de evaluación de una asignatura
  const MAX_MEMBERS = 12;                 // integrantes de un trabajo en grupo
  const BACKUP_KIND = 'university-os-backup';
  const COLS = ['subjects', 'units', 'documents', 'notes', 'assessments', 'sessions', 'events'];
  // Colecciones que no existen sin su asignatura (los eventos sí: su asignatura es opcional).
  const CHILD_COLS = ['units', 'documents', 'notes', 'assessments', 'sessions'];
  const UNIT_LINKED = ['documents', 'notes', 'sessions'];   // con unitId opcional
  const MAX_SERIES = 60;                  // eventos de una serie semanal (más de un curso)

  const state = emptyState();
  const memFiles = new Map();             // archivos en memoria si no se puede guardar
  const listeners = new Set();
  let saving = true;                      // false: IndexedDB no disponible (modo sin guardado)
  let loadError = null;
  let pending = 0;

  function emptyState() {
    return {
      subjects: new Map(), units: new Map(), documents: new Map(), notes: new Map(), assessments: new Map(),
      sessions: new Map(), events: new Map(),
      settings: defaultSettings(), fileIds: new Set(), timer: null
    };
  }

  function defaultSettings() {
    return { name: '', academicYear: '', theme: 'auto', backupEveryDays: 14, lastBackupAt: 0, pinnedFolds: [] };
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
        grade: numOrNull(c.grade, 0, 10)
      });
    });
    return out;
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
        archived: !!r.archived,
        evaluation: cleanEvaluation(r.evaluation),
        evaluationNotes: txt(r.evaluationNotes, 2000),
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
    }
  };

  /** El cronómetro: marcas de tiempo, nunca un contador (sobrevive a recargas y suspensiones). */
  function cleanTimer(r) {
    if (!r || typeof r !== 'object' || !idOf(r.subjectId)) return null;
    const started = stamp(r.startedAt, 0);
    if (!started) return null;
    const pausedAt = stamp(r.pausedAt, 0);
    return {
      subjectId: idOf(r.subjectId),
      unitId: idOf(r.unitId) || null,
      startedAt: started,
      pausedAt: pausedAt && pausedAt >= started ? pausedAt : null,
      pausedMs: Math.max(0, Number(r.pausedMs) || 0)
    };
  }

  function cleanSettings(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const s = defaultSettings();
    s.name = txt(r.name, 60).trim();
    s.academicYear = txt(r.academicYear, 20).trim();
    s.theme = ['auto', 'light', 'dark'].indexOf(r.theme) > -1 ? r.theme : 'auto';
    s.backupEveryDays = [0, 7, 14, 30].indexOf(r.backupEveryDays) > -1 ? r.backupEveryDays : 14;
    s.lastBackupAt = stamp(r.lastBackupAt, 0);
    s.pinnedFolds = Array.isArray(r.pinnedFolds)
      ? r.pinnedFolds.filter(function (x) { return typeof x === 'string'; }).slice(0, 20) : [];
    return s;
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
    // Un evento de una asignatura que ya no existe se queda, sin asignatura.
    st.events.forEach(function (e) {
      if (e.subjectId && !st.subjects.has(e.subjectId)) { e.subjectId = null; changed.push(['events', e]); }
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
    return D.run(stores, fn).then(function () { return true; }, function (err) {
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

    const reads = COLS.map(function (c) { return D.getAll(c); });
    reads.push(D.getAll('meta'), D.getAllKeys('files'));
    const res = await Promise.all(reads);

    COLS.forEach(function (c, i) {
      state[c].clear();
      res[i].forEach(function (raw) {
        const r = CLEAN[c](raw);
        if (r) state[c].set(r.id, r);
      });
    });
    const meta = res[COLS.length] || [];
    const metaOf = function (key) { const m = meta.find(function (x) { return x && x.key === key; }); return m ? m.value : null; };
    state.settings = cleanSettings(metaOf('settings'));
    state.timer = cleanTimer(metaOf('timer'));
    state.fileIds = new Set(res[COLS.length + 1] || []);

    const fixes = repair(state);
    if (fixes.removed.length || fixes.changed.length) {
      write(CHILD_COLS.concat(['events']), function (st) {
        fixes.removed.forEach(function (x) { st[x[0]].delete(x[1]); });
        fixes.changed.forEach(function (x) { st[x[0]].put(x[1]); });
      });
    }
    if (fixes.timerFixed) persistTimer(true);
    return { ok: true };
  }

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
    saveRaw('subjects', rec);
    // Bloques quitados del sistema de evaluación: sus evaluaciones se quedan, sin bloque.
    bySubject('assessments', rec.id).forEach(function (a) {
      if (a.componentId && !componentOk(rec, a.componentId)) saveRaw('assessments', Object.assign({}, a, { componentId: null, updatedAt: now }));
    });
    return rec;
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

    state.subjects.delete(sid);
    cols.forEach(function (c) { kids[c].forEach(function (id) { state[c].delete(id); }); });
    fileIds.forEach(function (f) { state.fileIds.delete(f); memFiles.delete(f); });
    if (stopTimer) state.timer = null;
    changed('subjects', sid);

    return write(['subjects', 'files', 'meta'].concat(cols), function (s) {
      s.subjects.delete(sid);
      cols.forEach(function (c) { kids[c].forEach(function (id) { s[c].delete(id); }); });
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
    const rec = CLEAN.units(Object.assign({}, prev, { title: data.title }, { updatedAt: Date.now() }));
    return saveRaw('units', rec);
  }

  /** El estado lo decide el usuario; se guarda cuándo cambió, para el repaso espaciado futuro. */
  function setUnitStatus(id, status) {
    const u = state.units.get(id);
    if (!u || u.status === status || !U.byId(U.UNIT_STATUS, status)) return null;
    const now = Date.now();
    return saveRaw('units', Object.assign({}, u, {
      status: status, statusAt: now, updatedAt: now,
      history: u.history.concat([{ s: status, at: now }]).slice(-30)
    }));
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
    if (saving) {
      ok = await write(['documents', 'files'], function (s) {
        s.files.put({ id: fileId, blob: file });
        s.documents.put(rec);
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
    if (d.fileId) { state.fileIds.delete(d.fileId); memFiles.delete(d.fileId); }
    changed('documents', id);
    return write(['documents', 'files'], function (s) {
      s.documents.delete(id);
      if (d.fileId) s.files.delete(d.fileId);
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

  /** Crea el evento y sus repeticiones semanales hasta `until` (incluido), como una serie. */
  function addEventSeries(data, until) {
    if (!U.isKey(data.date) || !U.isKey(until) || until < data.date) return [];
    const now = Date.now();
    const seriesId = U.uid();
    const recs = [];
    for (let d = data.date; d <= until && recs.length < MAX_SERIES; d = U.addDays(d, 7)) {
      const r = cleanEvent(Object.assign({}, data, { id: U.uid(), date: d, seriesId: seriesId, createdAt: now, updatedAt: now }));
      if (r) recs.push(r);
    }
    recs.forEach(function (r) { state.events.set(r.id, r); });
    changed('events');
    write('events', function (s) { recs.forEach(function (r) { s.events.put(r); }); });
    return recs;
  }

  /* ── Borrar y deshacer (genérico) ────────────────────────── */

  /** Borra varios registros de una colección sin hijos. Devuelve los borrados (para deshacer). */
  function deleteMany(col, ids) {
    if (['sessions', 'events', 'notes', 'assessments'].indexOf(col) < 0) return [];
    const recs = ids.map(function (id) { return state[col].get(id); }).filter(Boolean);
    if (!recs.length) return [];
    recs.forEach(function (r) { state[col].delete(r.id); });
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
      if (col === 'events') return rec.subjectId && !state.subjects.has(rec.subjectId) ? Object.assign({}, rec, { subjectId: null }) : rec;
      if (!state.subjects.has(rec.subjectId)) return null;
      if (rec.unitId && !unitBelongs(rec.unitId, rec.subjectId)) return Object.assign({}, rec, { unitId: null });
      return rec;
    }).filter(Boolean);
    if (!ok.length) return;
    ok.forEach(function (r) { state[col].set(r.id, r); });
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
    state.timer = { subjectId: sid, unitId: unitBelongs(unitId, sid) ? unitId : null, startedAt: Date.now(), pausedAt: null, pausedMs: 0 };
    persistTimer();
    return state.timer;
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
    state.timer = Object.assign({}, t, { pausedMs: t.pausedMs + Math.max(0, Date.now() - t.pausedAt), pausedAt: null });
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
    state.settings = cleanSettings(Object.assign({}, state.settings, patch));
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
      note: 'Copia de University OS: asignaturas (con su sistema de evaluación), temas, apuntes, evaluaciones y trabajos, sesiones de estudio, eventos, ajustes ' +
        'y la lista de documentos. El contenido de los documentos solo va en la copia completa (.zip).',
      data: data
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
    return { state: st, counts: counts, exportedAt: obj.exportedAt || '', files: files };
  }

  /**
   * Reemplaza todos los datos por los de la copia, en una transacción.
   * Los archivos no se tocan: los documentos cuyo archivo ya está en este
   * navegador siguen abriéndose; los demás se marcan como no disponibles.
   */
  async function importData(parsed) {
    const st = parsed.state;
    const ok = await write(COLS.concat(['meta']), function (s) {
      COLS.forEach(function (c) {
        s[c].clear();
        st[c].forEach(function (r) { s[c].put(r); });
      });
      s.meta.put({ key: 'settings', value: st.settings });
      s.meta.put({ key: 'timer', value: null });   // un cronómetro de los datos anteriores no tiene sentido
    });
    if (!ok) return false;
    COLS.forEach(function (c) { state[c] = st[c]; });
    state.settings = st.settings;
    state.timer = null;
    changed('all');
    return true;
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

  /** Borra todo: datos, archivos y ajustes. */
  async function wipeAll() {
    const ok = await write(COLS.concat(['files', 'meta']), function (s) {
      COLS.concat(['files', 'meta']).forEach(function (c) { s[c].clear(); });
    });
    if (!ok) return false;
    const fresh = emptyState();
    Object.keys(fresh).forEach(function (k) { state[k] = fresh[k]; });
    memFiles.clear();
    changed('all');
    return true;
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

  function counts() {
    const c = {};
    COLS.forEach(function (k) { c[k] = state[k].size; });
    c.bytes = values('documents').reduce(function (n, d) { return n + (d.size || 0); }, 0);
    c.minutes = values('sessions').reduce(function (n, x) { return n + x.minutes; }, 0);
    return c;
  }

  return {
    load, subscribe,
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
    timer: function () { return state.timer; }, timerElapsed,
    hasFile, counts, footprint,
    // escritura
    saveSubject, deleteSubject,
    addUnits, saveUnit, setUnitStatus, moveUnit, deleteUnit, restoreUnit,
    addDocuments, updateDocument, replaceFile, getFile, deleteDocument,
    saveNote, deleteNote,
    saveAssessment, setAssessmentStatus, deleteAssessment,
    saveSession, deleteSession,
    saveEvent, addEventSeries, deleteEvent, deleteMany,
    startTimer, pauseTimer, resumeTimer, setTimerTarget, clearTimer,
    restore, restoreMany, updateSettings,
    // copias y mantenimiento
    exportData, parseBackup, importData, putFiles, wipeAll, orphanFiles, purgeFiles
  };
})();
