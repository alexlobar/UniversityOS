/* University OS — expediente: las asignaturas aprobadas de todos los cursos, la
   media ponderada por créditos y los créditos que llevas. Las notas son las que
   pone el usuario (las oficiales); la app solo las suma y las pondera. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const f2 = function (n) { return U.fmtNum(n, 2); };
  const f1 = function (n) { return U.fmtNum(n, 1); };
  const r2 = function (n) { return Math.round(n * 100) / 100; };

  /* ── Alta y edición ─────────────────────────────────────── */

  /** d (alta): valores iniciales; d.subjectId = viene de una asignatura de la app (se ofrece archivarla). */
  function openForm(id, d) {
    const r = id ? S.record(id) : null;
    d = d || {};
    const fromSubject = !r && d.subjectId ? S.subject(d.subjectId) : null;
    const values = r
      ? Object.assign({}, r, { kind: r.recognized ? 'recognized' : 'graded' })
      : Object.assign({ kind: 'graded', year: U.academicYear(S.settings().academicYear), type: '', call: '', semester: '', archive: true }, d);

    const fields = [
      { name: 'name', label: 'Asignatura', required: true, maxlength: 160, autofocus: !fromSubject, placeholder: 'Ej. Cálculo I' },
      { name: 'credits', label: 'Créditos ECTS', type: 'number', min: 0, max: 60, step: 0.5, width: 'third', inputmode: 'decimal', required: true },
      { name: 'level', label: 'Curso de la carrera', type: 'select', options: U.LEVELS, width: 'third' },
      { name: 'year', label: 'Año académico', width: 'third', placeholder: '2024-25', maxlength: 12,
        validate: function (v) { return v && !U.academicYear(v) ? 'Escríbelo como 2024-25.' : ''; } },
      { name: 'semester', label: 'Periodo', type: 'select', options: U.SEMESTERS, width: 'third' },
      { name: 'kind', label: 'Resultado', type: 'segmented', options: [{ id: 'graded', name: 'Con nota' }, { id: 'recognized', name: 'Reconocida sin nota' }],
        hint: 'Las reconocidas o convalidadas sin nota suman créditos, pero no entran en la media.' },
      { name: 'grade', label: 'Nota (sobre 10)', type: 'number', min: 0, max: 10, step: 0.01, width: 'third', inputmode: 'decimal', autofocus: !!fromSubject,
        hint: d.gradeHint || '',
        validate: function (v, all) {
          if (all.kind !== 'graded') return '';
          if (v == null) return 'Pon la nota.';
          return v < 5 ? 'El expediente guarda las aprobadas: la nota tiene que ser 5 o más.' : '';
        } },
      { name: 'honors', label: 'Mención', type: 'toggle', toggleLabel: 'Matrícula de honor', width: 'twothird' },
      { name: 'type', label: 'Carácter', type: 'select', options: U.RECORD_TYPES, width: 'half' },
      { name: 'call', label: 'Convocatoria', type: 'select', options: U.CALLS, width: 'half' },
      { name: 'code', label: 'Código', maxlength: 40, width: 'third' },
      { name: 'notes', label: 'Notas', type: 'textarea', rows: 2, maxlength: 2000, placeholder: 'Profesorado, cómo fue, lo que quieras recordar…' }
    ];
    if (fromSubject && !fromSubject.archived) {
      fields.push({ name: 'archive', label: 'Asignatura de la app', type: 'toggle',
        toggleLabel: 'Archivar «' + fromSubject.name + '»', hint: 'Deja de salir en el inicio. No se borra nada: temas, apuntes y documentos siguen ahí.' });
    }

    const form = ui.form(fields, values, {
      onSubmit: function () { if (save()) m.close(true); },
      onChange: function (name, v) { sync(v); }
    });
    function sync(v) {
      form.show('grade', v.kind === 'graded');
      form.show('honors', v.kind === 'graded' && v.grade != null && v.grade >= 9);
    }
    sync(form.get());
    form.node.addEventListener('input', function () { sync(form.get()); });

    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      const recognized = v.kind === 'recognized';
      const rec = S.saveRecord({
        id: r ? r.id : null, subjectId: r ? r.subjectId : (fromSubject ? fromSubject.id : null),
        name: v.name, credits: v.credits, year: v.year, semester: v.semester, level: v.level, recognized: recognized,
        grade: recognized ? null : v.grade, honors: !recognized && v.honors,
        type: v.type, call: v.call, code: v.code, notes: v.notes
      });
      if (!rec) return false;
      // Se vuelve a leer: si la asignatura ya no existe, archivarla la crearía de nuevo, vacía.
      const cur = fromSubject && S.subject(fromSubject.id);
      if (cur && v.archive && !cur.archived) S.saveSubject({ id: cur.id, archived: true });
      ui.toast(r ? 'Cambios guardados' : fromSubject ? '«' + rec.name + '» ya está en tu expediente' : 'Añadida al expediente', {
        type: 'success',
        action: fromSubject ? { label: 'Ver expediente', onClick: function () { UOS.router.go('expediente'); } } : null
      });
      return true;
    }

    const m = ui.modal({
      title: r ? 'Editar asignatura del expediente' : fromSubject ? 'Pasar al expediente' : 'Añadir al expediente',
      subtitle: fromSubject ? fromSubject.name : null,
      body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [
        r ? { label: 'Eliminar', kind: 'danger-ghost', icon: 'trash', onClick: function () { remove(r.id); } } : null,
        { spacer: true },
        { label: 'Cancelar', kind: 'ghost' },
        { label: r ? 'Guardar' : 'Añadir', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  function remove(id) {
    const rec = S.deleteMany('records', [id])[0];
    if (rec) ui.toast('Quitada del expediente', { action: { label: 'Deshacer', onClick: function () { S.restore('records', rec); } } });
  }

  /** Desde una asignatura actual: con la nota final calculada (si la hay) como punto de partida. */
  function fromSubject(sid) {
    const s = S.subject(sid);
    if (!s) return;
    const prev = S.recordOf(sid);
    if (prev) { openForm(prev.id); return; }
    const ev = C.evaluation(sid);
    const final = ev && ev.final != null ? r2(ev.final) : null;
    openForm(null, {
      subjectId: sid, name: s.name, code: s.code, credits: s.credits, semester: s.semester, level: s.level, grade: final,
      gradeHint: final != null ? 'Con tus notas sale un ' + f2(final) + '. Si la del acta es distinta, pon la del acta.' : 'La nota del acta.'
    });
  }

  const CBT_TYPES = U.RECORD_TYPES.filter(function (t) { return t.id && t.id !== 'other'; });

  function openDegree() {
    const st = S.settings();
    const form = ui.form([
      { name: 'degreeName', label: 'Estudios', maxlength: 120, placeholder: 'Ej. Grado en Ingeniería Informática', autofocus: true },
      { name: 'degreeCredits', label: 'Créditos para terminar', type: 'number', min: 1, max: 600, step: 0.5, inputmode: 'decimal',
        hint: 'Lo dice tu plan de estudios: un grado de cuatro años suele tener 240.' },
      { name: 'targetAverage', label: 'Media que quieres conseguir', type: 'number', min: 5, max: 10, step: 0.01, inputmode: 'decimal',
        hint: 'Opcional: la de una beca, un máster o tu propio objetivo. Te dirá qué media necesitas en lo que te queda.' },
      { name: 'creditsPerLevel', label: 'Créditos de cada curso', type: 'number', min: 1, max: 120, step: 0.5, inputmode: 'decimal', placeholder: '60',
        hint: 'Para ver lo que te falta de cada curso (1.º, 2.º…). Si lo dejas vacío, se usan 60.' },
      { type: 'heading', label: 'Créditos por carácter (opcional)', hint: 'Los que pide tu plan de estudios de cada tipo. Así verás cuántos te faltan de cada uno.' }
    ].concat(CBT_TYPES.map(function (t) {
      return { name: 'cbt_' + t.id, label: t.name, type: 'number', min: 0, max: 600, step: 0.5, inputmode: 'decimal', width: 'half' };
    })), Object.assign({ degreeName: st.degreeName, degreeCredits: st.degreeCredits, targetAverage: st.targetAverage, creditsPerLevel: st.creditsPerLevel },
      CBT_TYPES.reduce(function (o, t) { o['cbt_' + t.id] = st.creditsByType[t.id] != null ? st.creditsByType[t.id] : null; return o; }, {})),
    { onSubmit: function () { if (save()) m.close(true); } });
    function save() {
      if (!form.validate()) return false;
      const v = form.get();
      const cbt = {};
      CBT_TYPES.forEach(function (t) { if (v['cbt_' + t.id] != null) cbt[t.id] = v['cbt_' + t.id]; delete v['cbt_' + t.id]; });
      v.creditsByType = cbt;
      S.updateSettings(v);
      ui.toast('Datos guardados', { type: 'success' });
      return true;
    }
    const m = ui.modal({
      title: 'Datos de tus estudios', size: 'sm', body: form.node,
      beforeClose: UOS.feature.subjects.discardGuard(form),
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }]
    });
  }

  /* ── Pegar la tabla del expediente ───────────────────────────
     Se copia de la web de la universidad (columnas con tabulador) o de un PDF.
     La app adivina qué es cada columna y se puede corregir antes de añadir. */

  const YEAR_RE = /^\s*(?:19|20)\d{2}\s*[-/]\s*(?:(?:19|20)?\d{2})\s*$/;
  const NUM_RE = /^\d{1,3}(?:[.,]\d{1,3})?$/;
  const QUAL_RE = /aprobad|notable|sobresaliente|matr[ií]cula|\bmh\b|\bapto\b|reconocid|convalidad|adaptad|suspens|no presentad|\bnp\b/i;
  const FAIL_RE = /suspens|no presentad|\bnp\b|no apto/i;
  const RECOG_RE = /reconocid|convalidad|adaptad|\bapto\b/i;
  const HONORS_RE = /matr[ií]cula|\bmh\b/i;
  const TYPE_RE = /^(?:fb|ob|op|tfg|pe|b[aá]sica|formaci[oó]n b|obligatori|optativ|trabajo (?:de )?fin|pr[aá]cticas ext)/i;
  const CALL_RE = /ordinari|^ord\.?$|^extr?\.?$/i;
  const ROLES = [
    { id: 'skip', name: 'No usar' }, { id: 'name', name: 'Asignatura' }, { id: 'credits', name: 'Créditos' },
    { id: 'grade', name: 'Nota' }, { id: 'qual', name: 'Calificación' }, { id: 'year', name: 'Curso' },
    { id: 'type', name: 'Carácter' }, { id: 'call', name: 'Convocatoria' }, { id: 'code', name: 'Código' }
  ];
  const HEAD = [['code', /c[oó]digo|^c[oó]d\.?$/i], ['credits', /cr[eé]d|ects/i], ['grade', /^nota|num[eé]ric/i],
    ['qual', /calificaci|calif/i], ['year', /curso|a[nñ]o/i], ['type', /tipo|car[aá]cter/i], ['call', /convocatoria|^conv/i],
    ['name', /asignatura|nombre|materia|descripci/i]];
  const MAX_PREVIEW = 8;

  const toNum = function (t) { return Number(String(t).replace(',', '.')); };
  /** Primer número de un texto que no pase de max («8,5 Notable» → 8,5). */
  function numIn(text, max) {
    const all = String(text || '').match(/\d{1,3}(?:[.,]\d{1,3})?/g) || [];
    for (const t of all) { const n = toNum(t); if (n <= max) return n; }
    return null;
  }
  function typeFrom(t) {
    t = String(t || '');
    if (/fin de grado|^tfg\b|trabajo fin/i.test(t)) return 'thesis';
    if (/pr[aá]cticas ext|^pe\b/i.test(t)) return 'internship';
    if (/b[aá]sic|^fb\b/i.test(t)) return 'basic';
    if (/obligator|^ob\b/i.test(t)) return 'mandatory';
    if (/optativ|^op\b/i.test(t)) return 'optional';
    return '';
  }
  function callFrom(t) { return /extra/i.test(t) ? 'extra' : /ordinari|^ord/i.test(t) ? 'ord' : ''; }

  /** Sin columnas claras (copiado de un PDF): el texto seguido es un dato y cada número, otro. */
  function tokens(line) {
    const out = [];
    let words = [];
    line.trim().split(/\s+/).forEach(function (t) {
      if (NUM_RE.test(t) || YEAR_RE.test(t)) { if (words.length) { out.push(words.join(' ')); words = []; } out.push(t); }
      else words.push(t);
    });
    if (words.length) out.push(words.join(' '));
    return out;
  }

  function splitRows(text) {
    const lines = String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/ /g, ' '); })
      .filter(function (l) { return l.trim(); });
    if (!lines.length) return [];
    const most = function (re) { return lines.filter(function (l) { return re.test(l.trim()); }).length >= lines.length / 2; };
    let split;
    if (lines.some(function (l) { return l.indexOf('\t') > -1; })) split = function (l) { return l.split('\t'); };
    else if (most(/;/)) split = function (l) { return l.split(';'); };
    else if (most(/\S {2,}\S/)) split = function (l) { return l.trim().split(/ {2,}/); };
    else split = tokens;
    return lines.map(function (l) { return split(l).map(function (c) { return c.trim(); }); }).slice(0, 400);
  }

  function headerRoles(cells) {
    if (cells.some(function (c) { return NUM_RE.test(c); })) return null;
    const roles = cells.map(function (c) {
      const h = HEAD.find(function (x) { return x[1].test(c); });
      return h ? h[0] : 'skip';
    });
    const used = roles.filter(function (r) { return r !== 'skip'; });
    if (used.length < 2) return null;
    return roles.map(function (r, i) { return r !== 'skip' && roles.indexOf(r) !== i ? 'skip' : r; });
  }

  function guessRoles(rows, ncol) {
    const roles = new Array(ncol).fill('skip');
    const share = function (vals, f) { return vals.length ? vals.filter(f).length / vals.length : 0; };
    const cols = [];
    for (let i = 0; i < ncol; i++) {
      const vals = rows.map(function (r) { return r[i] || ''; }).filter(Boolean);
      cols.push({
        i: i, vals: vals,
        len: vals.reduce(function (n, v) { return n + v.length; }, 0) / (vals.length || 1),
        alpha: share(vals, function (v) { return /[a-záéíóúñü]{3}/i.test(v); }),
        num: share(vals, function (v) { return NUM_RE.test(v); })
      });
    }
    cols.forEach(function (c) {
      if (!c.vals.length) return;
      const is = function (re, min) { return share(c.vals, function (v) { return re.test(v); }) >= min; };
      if (is(YEAR_RE, 0.6)) roles[c.i] = 'year';
      else if (is(/^[A-Za-z]{0,5}\d{4,}[A-Za-z]?$/, 0.6)) roles[c.i] = 'code';
      else if (is(QUAL_RE, 0.5)) roles[c.i] = 'qual';
      else if (is(TYPE_RE, 0.6)) roles[c.i] = 'type';
      else if (is(CALL_RE, 0.6)) roles[c.i] = 'call';
    });
    // Columnas de números: los créditos se repiten (6, 6, 4,5…); las notas varían y llevan decimales.
    const nums = cols.filter(function (c) { return roles[c.i] === 'skip' && c.vals.length && c.num >= 0.6; }).map(function (c) {
      const v = c.vals.filter(function (x) { return NUM_RE.test(x); }).map(toNum);
      const freq = {};
      v.forEach(function (x) { freq[x] = (freq[x] || 0) + 1; });
      const mode = Math.max.apply(null, Object.keys(freq).map(function (k) { return freq[k]; })) / v.length;
      const dec = share(v, function (x) { return !Number.isInteger(x * 2); });
      const credLike = share(v, function (x) { return x > 0 && x <= 30 && Number.isInteger(x * 2); });
      const max = Math.max.apply(null, v);
      return { i: c.i, credit: credLike + mode - dec, grade: (max <= 10 ? 1 : -9) + dec + (1 - mode) };
    });
    if (nums.length === 1) roles[nums[0].i] = nums[0].grade > nums[0].credit ? 'grade' : 'credits';
    else if (nums.length > 1) {
      let best = null;
      nums.forEach(function (a) { nums.forEach(function (b) {
        if (a === b) return;
        const sc = a.credit + b.grade;
        if (!best || sc > best.sc) best = { c: a.i, g: b.i, sc: sc };
      }); });
      roles[best.c] = 'credits';
      roles[best.g] = 'grade';
    }
    const name = cols.filter(function (c) { return roles[c.i] === 'skip' && c.alpha >= 0.6; })
      .sort(function (a, b) { return b.len - a.len; })[0];
    if (name) roles[name.i] = 'name';
    return roles;
  }

  const keyOf = function (name, year) { return U.norm(name).replace(/\s+/g, ' ').trim() + '|' + (year || ''); };

  /** Cada fila → una asignatura aprobada, o el motivo por el que se salta. */
  function build(rows, roles, defYear) {
    const seen = new Set(S.records().map(function (r) { return keyOf(r.name, r.year); }));
    const out = [];
    const status = rows.map(function (cells) {
      const get = function (role) { const i = roles.indexOf(role); return i > -1 ? String(cells[i] || '').trim() : ''; };
      const name = get('name');
      if (!name) return 'sin nombre';
      const gtxt = get('grade'), qtxt = get('qual'), both = gtxt + ' ' + qtxt;
      let grade = numIn(gtxt, 10);
      if (grade == null) grade = numIn(qtxt, 10);
      if (FAIL_RE.test(both) || (grade != null && grade < 5)) return 'suspensa o no presentada';
      const recognized = grade == null && RECOG_RE.test(both);
      if (grade == null && !recognized) return 'sin nota';
      const year = U.academicYear(get('year')) || U.academicYear(defYear);
      const k = keyOf(name, year);
      if (seen.has(k)) return 'ya está en el expediente';
      seen.add(k);
      out.push({
        name: name, code: get('code'), credits: numIn(get('credits'), 60), grade: grade, recognized: recognized,
        honors: HONORS_RE.test(both), year: year, type: typeFrom(get('type')), call: callFrom(get('call'))
      });
      return 'ok';
    });
    return { list: out, status: status };
  }

  function openPaste() {
    let rows = [], roles = [], ncol = 0, headerRow = false;
    const area = el('textarea', { class: 'input textarea', rows: 6, spellcheck: 'false',
      placeholder: 'Asignatura\tCréditos\tNota\tCurso\nCálculo I\t6\t7,5 Notable\t2023-24\nFísica I\t6\t5,2 Aprobado\t2023-24' });
    const yearIn = el('input', { class: 'input', type: 'text', placeholder: '2023-24', maxlength: 12, value: '' });
    const preview = el('div', { class: 'paste-preview' });
    const summary = el('p', { class: 'small', 'aria-live': 'polite' });

    function readText() {
      rows = splitRows(area.value);
      ncol = rows.reduce(function (n, r) { return Math.max(n, r.length); }, 0);
      const h = rows.length ? headerRoles(rows[0]) : null;
      headerRow = !!h;
      if (h) { roles = h.concat(new Array(Math.max(0, ncol - h.length)).fill('skip')); rows = rows.slice(1); }
      else roles = guessRoles(rows, ncol);
      paint();
    }

    function paint() {
      U.clear(preview);
      const res = build(rows, roles, yearIn.value);
      const btn = m.box.querySelector('.modal__foot [data-primary]');
      if (btn) { btn.disabled = !res.list.length; btn.querySelector('span').textContent = res.list.length ? 'Añadir ' + res.list.length : 'Añadir'; }
      if (!rows.length) { summary.textContent = ''; return; }
      const head = el('tr', null, roles.map(function (role, i) {
        const sel = el('select', { class: 'select select--sm', 'aria-label': 'Qué es la columna ' + (i + 1) },
          ROLES.map(function (o) { return el('option', { value: o.id, text: o.name, selected: o.id === role }); }));
        sel.addEventListener('change', function () {
          if (sel.value !== 'skip') roles = roles.map(function (r, j) { return j !== i && r === sel.value ? 'skip' : r; });
          roles[i] = sel.value;
          paint();
        });
        return el('th', null, sel);
      }).concat([el('th', { class: 'paste-preview__res', text: '' })]));
      const body = rows.slice(0, MAX_PREVIEW).map(function (cells, k) {
        const st = res.status[k];
        return el('tr', { class: st === 'ok' ? null : 'is-skip' }, roles.map(function (role, i) {
          return el('td', { class: role === 'skip' ? 'is-off' : null, text: cells[i] || '' });
        }).concat([el('td', { class: 'paste-preview__res', text: st === 'ok' ? '✓' : 'Se salta: ' + st })]));
      });
      preview.appendChild(el('div', { class: 'table-wrap' }, el('table', { class: 'paste-table' }, [el('thead', null, head), el('tbody', null, body)])));
      if (rows.length > MAX_PREVIEW) preview.appendChild(el('p', { class: 'small muted', text: 'Y ' + U.plural(rows.length - MAX_PREVIEW, 'fila más', 'filas más') + '.' }));

      const why = {};
      res.status.forEach(function (s) { if (s !== 'ok') why[s] = (why[s] || 0) + 1; });
      const skipped = Object.keys(why).map(function (k) { return why[k] + ' ' + k; });
      const noYear = res.list.filter(function (r) { return !r.year; }).length;
      summary.textContent = (res.list.length ? 'Se añadirán ' + U.plural(res.list.length, 'asignatura aprobada', 'asignaturas aprobadas') + '.' : 'Ninguna fila sirve todavía: revisa qué es cada columna.') +
        (skipped.length ? ' Se saltan: ' + skipped.join(', ') + '.' : '') +
        (noYear ? ' ' + U.plural(noYear, 'queda', 'quedan') + ' sin curso: ponlo abajo o edítalas después.' : '') +
        (headerRow ? ' La primera fila eran los títulos.' : '');
    }

    area.addEventListener('input', U.debounce(readText, 250));
    yearIn.addEventListener('input', U.debounce(paint, 250));

    const body = el('div', { class: 'stack' }, [
      el('p', { class: 'muted small', text: 'Copia la tabla de tu expediente (de la web de tu universidad o de un PDF) y pégala aquí. Arriba de la vista previa puedes corregir qué es cada columna. Solo se añaden las aprobadas y las reconocidas; las suspensas y las repetidas se saltan.' }),
      area,
      el('label', { class: 'field field--inline' }, [el('span', { class: 'field__label', text: 'Curso para las filas que no lo traen' }), yearIn]),
      preview,
      summary
    ]);

    const m = ui.modal({
      title: 'Pegar del expediente', size: 'lg', body: body,
      beforeClose: function () {
        if (!area.value.trim()) return true;
        return ui.confirm({ title: '¿Salir sin añadir?', message: 'Lo que has pegado no se guardará.', confirmLabel: 'Salir', danger: true });
      },
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Añadir', kind: 'primary', primary: true, onClick: function () {
        const res = build(rows, roles, yearIn.value);
        if (!res.list.length) return false;
        const added = S.addRecords(res.list);
        ui.toast(U.plural(added.length, 'asignatura añadida', 'asignaturas añadidas') + ' al expediente', {
          type: 'success', action: { label: 'Deshacer', onClick: function () { S.deleteMany('records', added.map(function (r) { return r.id; })); } }
        });
        return true;
      } }]
    });
    paint();
  }

  /* ── Pantalla ────────────────────────────────────────────── */

  function stat(label, icon, value, sub) {
    return el('div', { class: 'stat' }, [
      el('div', { class: 'stat__top' }, [el('span', { class: 'stat__label', text: label }), el('span', { class: 'stat__icon' }, I.get(icon, 15))]),
      el('div', { class: 'stat__value', text: String(value) }),
      el('div', { class: 'stat__sub', text: sub })
    ]);
  }

  const SEM_SHORT = { '1C': '1.er cuatr.', '2C': '2.º cuatr.', anual: 'Anual' };
  /** Banda de la nota: suspenso, aprobado, notable, sobresaliente o matrícula. */
  function band(r) {
    if (r.honors) return 'mh';
    return r.grade >= 9 ? 'sb' : r.grade >= 7 ? 'nt' : r.grade >= 5 ? 'ap' : 'ss';
  }

  function row(r) {
    // Créditos, curso y cuatrimestre: cada dato en su pastilla, siempre en el mismo orden.
    const fact = function (cls, icon, text, title, extra) {
      return el('span', Object.assign({ class: 'rfact ' + cls, title: title }, extra || {}), [icon ? I.get(icon, 13) : el('i', { class: 'rfact__dot' }), el('span', { text: text })]);
    };
    const facts = el('span', { class: 'rrow__facts' }, [
      fact('rfact--ects' + (r.credits == null ? ' is-missing' : ''), 'flag', r.credits != null ? f1(r.credits) + ' ECTS' : 'Sin créditos', 'Créditos'),
      r.level ? fact('rfact--level', null, U.nameOf(U.LEVELS, r.level), 'Curso de la carrera', { 'data-level': r.level }) : fact('rfact--level is-missing', null, 'Sin curso', 'Curso de la carrera sin indicar', { 'data-level': '0' }),
      r.semester ? fact('rfact--sem', 'calendar', SEM_SHORT[r.semester] || U.nameOf(U.SEMESTERS, r.semester), U.nameOf(U.SEMESTERS, r.semester)) : null,
      r.code ? el('span', { class: 'rfact rfact--code', title: 'Código', text: r.code }) : null
    ]);
    // Convocatoria y carácter, bien visibles: etiqueta con texto (nunca solo color).
    const tags = el('span', { class: 'rrow__tags' }, [
      r.call === 'ord' ? ui.badge('Ordinaria', 'success') : r.call === 'extra' ? ui.badge('Extraordinaria', 'warning') : null,
      r.type ? ui.badge(U.nameOf(U.RECORD_TYPES, r.type), 'info') : null,
      r.honors ? ui.badge('MH', 'accent') : null
    ]);
    let side;
    if (r.recognized) side = ui.badge('Reconocida', 'neutral');
    else if (r.grade == null) side = el('span', { class: 'muted small', text: 'Sin nota' });
    else side = el('span', { class: 'gpill gpill--' + band(r), title: 'Nota sobre 10' }, [el('strong', { class: 'gpill__num', text: f2(r.grade) }),
      el('small', { class: 'gpill__label', text: r.honors ? 'Matrícula de honor' : C.gradeLabel(r.grade) })]);
    return el('button', { type: 'button', class: 'rrow' + (r.call === 'extra' ? ' rrow--extra' : ''), 'data-focus-key': 'rec-' + r.id, on: { click: function () { openForm(r.id); } } }, [
      el('span', { class: 'rrow__main' }, [el('span', { class: 'rrow__name', text: r.name }), tags.childNodes.length ? tags : null, facts]),
      side
    ]);
  }

  function yearCard(y) {
    const meta = [f1(y.credits) + ' ECTS', y.avg != null ? 'media ' + f2(y.avg) : ''].filter(Boolean).join(' · ');
    return el('section', { class: 'card card--list' }, [
      el('div', { class: 'group-head' }, [
        I.get('cap', 15),
        el('h3', { text: y.year ? 'Curso ' + y.year : 'Sin curso' }),
        el('span', { class: 'muted', text: String(y.count) }),
        el('span', { class: 'group-head__meta', text: meta })
      ]),
      el('div', { class: 'rows' }, y.items.map(row))
    ]);
  }

  /** Media objetivo: qué media necesitas en los créditos que te quedan. */
  function targetCard(t) {
    const g = C.targetAverage(t);
    const edit = ui.iconButton('edit', 'Cambiar la media objetivo', openDegree, { size: 'sm' });
    if (!g) {
      return ui.card({ title: 'Media objetivo', icon: 'target', action: edit, body: el('div', { class: 'stack stack--tight' }, [
        el('p', { class: 'small muted', text: '¿Necesitas una media para una beca, un máster o tu propio objetivo? Ponla y verás qué media te hace falta en los créditos que te quedan.' }),
        el('div', null, ui.button('Poner media objetivo', { size: 'sm', icon: 'target', onClick: openDegree }))
      ]) });
    }
    let body;
    if (g.missing === 'total') {
      body = [el('p', { class: 'small', text: 'Para calcularlo hace falta saber cuántos créditos tiene tu carrera.' }),
        el('div', null, ui.button('Poner los créditos', { size: 'sm', onClick: openDegree }))];
    } else if (g.done) {
      body = [el('p', { class: 'small', text: 'Ya tienes todos los créditos: tu media es ' + (g.avg != null ? f2(g.avg) : '—') + (g.reached ? ', y llegas a tu objetivo.' : ', por debajo de tu objetivo.') })];
    } else {
      const lead = g.level === 'impossible'
        ? el('p', { class: 'small att__level att__level--over', text: 'Ya no se puede alcanzar: con un 10 en todo lo que te queda acabarías con ' + f2(g.max) + '.' })
        : g.level === 'safe'
          ? el('p', { class: 'small att__level att__level--ok', text: 'Aprobando todo lo que te queda, aunque sea con un 5, acabarías con ' + f2(g.min) + ': la tienes asegurada.' })
          : el('p', { class: 'target__need' }, [el('strong', { text: f2(g.need) }), el('span', { class: 'muted', text: 'de media en los ' + f1(g.remaining) + ' ECTS que te quedan' })]);
      body = [
        lead,
        el('p', { class: 'small muted', text: 'Tu objetivo: ' + f2(g.target) + '. Con lo que te queda, tu media final irá de ' + f2(g.min) + ' (todo con un 5) a ' + f2(g.max) + ' (todo con un 10).' +
          (g.level === 'need' && g.inProgress ? ' Este curso estás haciendo ' + f1(g.inProgress) + ' ECTS: sacar ' + f2(g.need) + ' de media en ellos te mantiene en camino.' : '') }),
        el('p', { class: 'small muted', text: 'Supone que todo lo que te queda se aprueba con nota; lo que te reconozcan sin nota no entra en la media.' })
      ];
    }
    return ui.card({ title: 'Media objetivo', icon: 'target', action: edit, body: el('div', { class: 'stack stack--tight' }, body) });
  }

  let callFilter = 'all';
  let listMode = 'list';          // 'list' (por años), 'table' (tabla compacta) o 'map' (mapa de la carrera)
  let tableSort = { key: 'year', dir: -1 };

  /** Vista compacta: una tabla con todas las asignaturas filtradas, ordenable por columnas. */
  function recordsTable(items) {
    const LV = function (r) { return r.level ? Number(r.level) : 99; };
    const SEMO = { '1C': 1, '2C': 2, anual: 3 };
    const COLS = [
      { key: 'name', label: 'Asignatura', val: function (r) { return U.norm(r.name); } },
      { key: 'credits', label: 'ECTS', num: true, val: function (r) { return r.credits == null ? -1 : r.credits; } },
      { key: 'level', label: 'Curso', val: LV },
      { key: 'semester', label: 'Cuatr.', val: function (r) { return SEMO[r.semester] || 9; } },
      { key: 'year', label: 'Año', val: function (r) { return r.year || ''; } },
      { key: 'call', label: 'Conv.', val: function (r) { return r.call || 'z'; } },
      { key: 'grade', label: 'Nota', num: true, val: function (r) { return r.recognized ? -1 : r.grade == null ? -2 : r.grade + (r.honors ? 0.001 : 0); } }
    ];
    const col = COLS.find(function (c) { return c.key === tableSort.key; }) || COLS[4];
    const list = items.slice().sort(function (a, b) {
      const x = col.val(a), y = col.val(b);
      if (x === y) return U.norm(a.name).localeCompare(U.norm(b.name));
      return (x < y ? -1 : 1) * tableSort.dir;
    });
    const head = el('tr', null, COLS.map(function (c) {
      const on = c.key === tableSort.key;
      return el('th', { scope: 'col', class: c.num ? 'num' : null, 'aria-sort': on ? (tableSort.dir > 0 ? 'ascending' : 'descending') : 'none' },
        el('button', { type: 'button', class: 'th-sort' + (on ? ' is-on' : ''), 'data-focus-key': 'ts-' + c.key, title: 'Ordenar por ' + c.label.toLowerCase(),
          on: { click: function () { tableSort = on ? { key: c.key, dir: -tableSort.dir } : { key: c.key, dir: c.num || c.key === 'year' ? -1 : 1 }; UOS.router.refresh(); } } },
          [c.label, el('span', { class: 'th-sort__arrow', 'aria-hidden': 'true', text: on ? (tableSort.dir > 0 ? '▲' : '▼') : '' })]));
    }));
    const body = list.map(function (r) {
      const grade = r.recognized ? el('span', { class: 'muted small', text: 'Reconocida' }) : r.grade == null ? el('span', { class: 'muted small', text: '—' })
        : el('span', { class: 'gtag gtag--' + band(r), title: r.honors ? 'Matrícula de honor' : C.gradeLabel(r.grade), text: f2(r.grade) + (r.honors ? ' ★' : '') });
      const tr = el('tr', { class: 'rtable__row', tabindex: '0', 'data-focus-key': 'rt-' + r.id, title: 'Abrir ' + r.name }, [
        el('td', { class: 'rtable__name' }, [el('span', { text: r.name }), r.code ? el('span', { class: 'rtable__code', text: r.code }) : null]),
        el('td', { class: 'num', text: r.credits != null ? f1(r.credits) : '—' }),
        el('td', null, r.level ? el('span', { class: 'rtable__lv', 'data-level': r.level }, [el('i'), el('span', { text: U.nameOf(U.LEVELS, r.level).replace(' curso', '') })]) : el('span', { class: 'muted', text: '—' })),
        el('td', { text: r.semester ? SEM_SHORT[r.semester] : '—' }),
        el('td', { class: 'muted', text: r.year || '—' }),
        el('td', null, r.call === 'ord' ? el('span', { class: 'ctag ctag--ord', text: 'Ord.' }) : r.call === 'extra' ? el('span', { class: 'ctag ctag--extra', text: 'Extra.' }) : el('span', { class: 'muted', text: '—' })),
        el('td', { class: 'num' }, grade)
      ]);
      tr.addEventListener('click', function () { openForm(r.id); });
      tr.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') openForm(r.id); });
      return tr;
    });
    const credits = items.reduce(function (n, r) { return n + (r.credits || 0); }, 0);
    const avg = wAvg(items);
    return el('section', { class: 'card card--flush' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table rtable' }, [
      el('thead', null, head),
      el('tbody', null, body),
      el('tfoot', null, el('tr', null, [
        el('th', { scope: 'row', text: U.plural(items.length, 'asignatura', 'asignaturas') }),
        el('td', { class: 'num', text: f1(credits) }),
        el('td', { colspan: '4', class: 'muted small', text: 'Media ponderada' }),
        el('td', { class: 'num' }, el('strong', { text: avg != null ? f2(avg) : '—' }))
      ]))
    ])));
  }

  /** Créditos por carácter: los que llevas y, si pusiste los del plan, los que te faltan. */
  function typeCard(t) {
    if (!t.byType.length) {
      return ui.card({ title: 'Créditos por carácter', icon: 'layers', body: el('div', { class: 'stack stack--tight' }, [
        el('p', { class: 'small muted', text: 'Pon el carácter de cada asignatura (básica, obligatoria, optativa…) y los créditos que pide tu plan de cada tipo: verás cuántos te faltan.' }),
        el('div', null, ui.button('Poner los del plan', { size: 'sm', onClick: openDegree }))
      ]) });
    }
    const anyReq = t.byType.some(function (x) { return x.required != null; });
    return ui.card({
      title: 'Créditos por carácter', icon: 'layers',
      action: ui.iconButton('edit', 'Poner los créditos del plan de cada carácter', openDegree, { size: 'sm' }),
      body: el('div', { class: 'stack stack--tight' }, t.byType.map(function (x) {
        if (x.required == null) {
          return el('div', { class: 'ctype' }, [el('div', { class: 'ctype__head' }, [el('span', { text: x.name }), el('span', { class: 'ctype__n', text: f1(x.credits) + ' ECTS' })])]);
        }
        const pctDone = x.required ? Math.min(100, x.credits / x.required * 100) : 100;
        return el('div', { class: 'ctype' }, [
          el('div', { class: 'ctype__head' }, [el('span', { text: x.name }), el('span', { class: 'ctype__n', text: f1(x.credits) + ' de ' + f1(x.required) + ' ECTS' })]),
          el('div', { class: 'meter' + (x.left ? '' : ' meter--success'), role: 'img', 'aria-label': U.fmtNum(pctDone, 0) + ' % de ' + x.name },
            el('div', { class: 'meter__fill', style: { width: r2(pctDone) + '%' } })),
          el('p', { class: 'small ' + (x.left ? 'muted' : 'att__level att__level--ok'), text: x.left ? 'Te faltan ' + f1(x.left) + ' ECTS' : 'Completado' })
        ]);
      }).concat(anyReq ? [] : [el('p', { class: 'small muted', text: 'Pon los créditos que pide tu plan de cada tipo para ver cuántos te faltan.' })]))
    });
  }

  /** Media de cada curso de la carrera (1.º, 2.º…), con las asignaturas que lo tienen indicado. */
  function levelCard() {
    const recs = S.records();
    const withLevel = recs.filter(function (r) { return r.level; });
    if (!withLevel.length) return null;
    const per = S.settings().creditsPerLevel || 60;
    const rows = U.LEVELS.filter(function (l) { return l.id; }).map(function (l) {
      const items = withLevel.filter(function (r) { return r.level === l.id; });
      if (!items.length) return null;
      const credits = items.reduce(function (n, r) { return n + (r.credits || 0); }, 0);
      const avg = wAvg(items);
      const pct = Math.min(100, credits / per * 100);
      const pending = S.subjects({ archived: false }).filter(function (s) { return s.level === l.id && !S.recordOf(s.id); });
      return el('div', { class: 'lvrow', 'data-level': l.id }, [
        el('span', { class: 'lvrow__dot' }),
        el('span', { class: 'lvrow__name', text: l.name }),
        el('span', { class: 'lvrow__meta muted small', text: f1(credits) + ' de ' + f1(per) + ' ECTS' }),
        el('strong', { class: 'lvrow__avg', text: avg != null ? f2(avg) : '—', title: avg != null ? 'Media ponderada por créditos' : 'Sin notas con créditos' }),
        el('div', { class: 'meter lvrow__meter' + (credits >= per ? ' meter--success' : ''), role: 'img', 'aria-label': U.fmtNum(pct, 0) + ' % de ' + l.name },
          el('div', { class: 'meter__fill', style: { width: r2(pct) + '%' } })),
        el('span', { class: 'lvrow__left small ' + (credits >= per ? 'att__level att__level--ok' : 'muted'),
          text: credits >= per ? 'Completo' : 'Te faltan ' + f1(per - credits) + ' ECTS' + (pending.length ? ' · ' + U.plural(pending.length, 'asignatura en curso', 'asignaturas en curso') : '') })
      ]);
    }).filter(Boolean);
    const missing = recs.length - withLevel.length;
    return ui.card({ title: 'Por curso', icon: 'cap', meta: f1(per) + ' ECTS cada uno',
      action: ui.iconButton('edit', 'Cambiar los créditos de cada curso', openDegree, { size: 'sm' }), body: el('div', { class: 'stack stack--tight' }, rows.concat([
      missing ? el('p', { class: 'small muted', text: U.plural(missing, 'asignatura no tiene', 'asignaturas no tienen') + ' el curso puesto y no cuenta' + (missing === 1 ? '' : 'n') + ' aquí: edítala' + (missing === 1 ? '' : 's') + ' para ponerlo.' }) : null
    ])) });
  }

  /* ── Evolución de la media ───────────────────────────────── */

  const SVG = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, kids) {
    const n = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) n.setAttribute(k, String(attrs[k])); });
    (kids || []).forEach(function (k) { if (k) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return n;
  }

  /** Media de cada curso (barras) y media acumulada del expediente (línea), solo con tus notas. */
  function evolutionCard(t) {
    const ys = t.years.filter(function (y) { return y.year && y.avg != null; }).slice().sort(function (a, b) { return a.year < b.year ? -1 : 1; });
    if (ys.length < 2) return null;
    let w = 0, s = 0;
    const pts = ys.map(function (y) {
      y.items.forEach(function (r) { if (!r.recognized && r.grade != null && r.credits) { w += r.credits; s += r.credits * r.grade; } });
      return { year: y.year, avg: y.avg, cum: w ? s / w : null };
    });
    const W = 560, H = 210, L = 30, R = 10, T = 18, B = 28;
    const lo = Math.max(0, Math.floor(Math.min.apply(null, pts.map(function (p) { return Math.min(p.avg, p.cum); })) - 0.5));
    const y = function (v) { return T + (10 - v) / (10 - lo) * (H - T - B); };
    const band = (W - L - R) / pts.length;
    const bw = Math.min(46, band * 0.5);
    const cx = function (i) { return L + band * i + band / 2; };
    const kids = [];
    for (let g = lo; g <= 10; g++) {
      kids.push(svg('line', { x1: L, x2: W - R, y1: y(g), y2: y(g), class: 'evo__grid' }));
      kids.push(svg('text', { x: L - 6, y: y(g) + 3.5, class: 'evo__axis', 'text-anchor': 'end' }, [String(g)]));
    }
    pts.forEach(function (p, i) {
      const top = y(p.avg), h = y(lo) - top;
      kids.push(svg('path', { class: 'evo__bar', d: 'M' + (cx(i) - bw / 2) + ',' + y(lo) + 'V' + (top + 4) + 'q0,-4 4,-4h' + (bw - 8) + 'q4,0 4,4V' + y(lo) + 'Z' },
        [svg('title', {}, ['Curso ' + p.year + ': media ' + f2(p.avg)])]));
      if (h > 0) kids.push(svg('text', { x: cx(i), y: top - 5, class: 'evo__val', 'text-anchor': 'middle' }, [f2(p.avg)]));
      kids.push(svg('text', { x: cx(i), y: H - 9, class: 'evo__axis', 'text-anchor': 'middle' }, [p.year]));
    });
    kids.push(svg('polyline', { class: 'evo__line', points: pts.map(function (p, i) { return cx(i) + ',' + y(p.cum); }).join(' ') }));
    pts.forEach(function (p, i) {
      kids.push(svg('circle', { class: 'evo__dot', cx: cx(i), cy: y(p.cum), r: 4.5 }, [svg('title', {}, ['Media acumulada hasta ' + p.year + ': ' + f2(p.cum)])]));
    });
    const chart = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'evo__svg', role: 'img', 'aria-label': 'Media de cada curso y media acumulada' }, kids);
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    const diff = last.cum - prev.cum;
    return ui.card({ title: 'Evolución de tu media', icon: 'chart', body: el('div', { class: 'stack stack--tight' }, [
      el('div', { class: 'evo__legend' }, [
        el('span', null, [el('i', { class: 'evo__key evo__key--bar' }), el('span', { text: 'Media del curso' })]),
        el('span', null, [el('i', { class: 'evo__key evo__key--line' }), el('span', { text: 'Media acumulada del expediente' })])
      ]),
      el('div', { class: 'evo' }, chart),
      el('p', { class: 'small muted', text: 'Tu media acumulada ' + (Math.abs(diff) < 0.005 ? 'se mantiene en ' + f2(last.cum) : (diff > 0 ? 'sube' : 'baja') + ' de ' + f2(prev.cum) + ' a ' + f2(last.cum)) + ' con el curso ' + last.year + '. Solo cuentan las asignaturas con nota y créditos.' }),
      el('details', { class: 'evo__table' }, [el('summary', { text: 'Ver en tabla' }),
        el('table', { class: 'table' }, [
          el('thead', null, el('tr', null, [el('th', { text: 'Curso' }), el('th', { text: 'Media del curso' }), el('th', { text: 'Acumulada' })])),
          el('tbody', null, pts.map(function (p) { return el('tr', null, [el('td', { text: p.year }), el('td', { text: f2(p.avg) }), el('td', { text: f2(p.cum) })]); }))
        ])])
    ]) });
  }

  /** Media ponderada por créditos de unas asignaturas (solo las que tienen nota y créditos). */
  function wAvg(list) {
    let w = 0, s = 0;
    list.forEach(function (r) { if (!r.recognized && r.grade != null && r.credits) { w += r.credits; s += r.credits * r.grade; } });
    return w > 0 ? s / w : null;
  }

  /** Cuántas asignaturas aprobaste en ordinaria y en extraordinaria (solo con lo que has indicado). */
  function callsCard() {
    const recs = S.records().filter(function (r) { return !r.recognized; });
    const ord = recs.filter(function (r) { return r.call === 'ord'; });
    const ext = recs.filter(function (r) { return r.call === 'extra'; });
    if (!ord.length && !ext.length) return null;
    const none = recs.length - ord.length - ext.length;
    const ects = function (l) { return f1(l.reduce(function (a, r) { return a + (r.credits || 0); }, 0)); };
    const known = ord.length + ext.length;
    const line = function (label, tone, l) {
      return el('div', { class: 'callrow' }, [ui.badge(label, tone),
        el('strong', { text: String(l.length) }),
        el('span', { class: 'muted small', text: ects(l) + ' ECTS · ' + U.fmtNum(l.length / known * 100, 0) + ' %' + (wAvg(l) != null ? ' · media ' + f2(wAvg(l)) : '') })]);
    };
    return ui.card({ title: 'Por convocatoria', icon: 'flag', body: el('div', { class: 'stack stack--tight' }, [
      line('Ordinaria', 'success', ord),
      line('Extraordinaria', 'warning', ext),
      el('div', { class: 'meter meter--split', role: 'img', 'aria-label': U.fmtNum(ord.length / known * 100, 0) + ' % en ordinaria' },
        el('div', { class: 'meter__fill', style: { width: r2(ord.length / known * 100) + '%' } })),
      none ? el('p', { class: 'small muted', text: U.plural(none, 'asignatura sin convocatoria indicada no cuenta', 'asignaturas sin convocatoria indicada no cuentan') + ' aquí: edítala' + (none === 1 ? '' : 's') + ' para ponerla.' }) : null
    ]) });
  }

  function sideCards(t) {
    const out = [UOS.feature.course.carriedCard()].filter(Boolean);
    if (t.total) {
      const pct = Math.min(100, t.credits / t.total * 100);
      out.push(ui.card({ title: 'Progreso de tus estudios', icon: 'flag', body: el('div', { class: 'stack stack--tight' }, [
        el('div', { class: 'meter', role: 'img', 'aria-label': f1(pct) + ' % de los créditos' }, el('div', { class: 'meter__fill', style: { width: r2(pct) + '%' } })),
        el('p', { text: f1(t.credits) + ' de ' + f1(t.total) + ' ECTS (' + U.fmtNum(pct, 0) + ' %)' }),
        el('p', { class: 'small muted', text: t.remaining ? 'Te quedan ' + f1(t.remaining) + ' ECTS' + (t.inProgress ? '; este curso estás haciendo ' + f1(t.inProgress) + '.' : '.') : 'Ya tienes todos los créditos.' })
      ]) }));
    }
    out.push(targetCard(t));
    const fin = UOS.feature.career.finalCard(t);
    if (fin) out.push(fin);
    const calls = callsCard();
    if (calls) out.push(calls);
    out.push(typeCard(t));
    const lv = levelCard();
    if (lv) out.push(lv);
    out.push(UOS.feature.career.requirementsCard(t));
    out.push(ui.card({ title: 'Planifica', icon: 'calendar', body: el('div', { class: 'tool-list' }, [
      ui.button('Planes de matrícula', { icon: 'list', onClick: function () { UOS.feature.career.openPlanner(); } }),
      ui.button('Resumen del cuatrimestre', { icon: 'chart', onClick: function () { UOS.feature.career.openSemesterSummary(); } })
    ]) }));
    const notes = ['Media ponderada: cada nota cuenta según sus créditos (Σ créditos × nota ÷ Σ créditos), solo con las aprobadas con nota.'];
    if (t.recognized) notes.push(U.plural(t.recognized, 'reconocida sin nota suma', 'reconocidas sin nota suman') + ' créditos, pero no entra' + (t.recognized === 1 ? '' : 'n') + ' en la media.');
    if (t.noCredits) notes.push(U.plural(t.noCredits, 'asignatura sin créditos no cuenta', 'asignaturas sin créditos no cuentan') + ' en la media ponderada: edítala' + (t.noCredits === 1 ? '' : 's') + ' para ponerlos.');
    notes.push('La matrícula de honor cuenta con su nota. Tu universidad puede redondear o calcular alguna media de otra forma (becas, másteres): para trámites, vale la de tu certificado.');
    out.push(ui.card({ title: 'Cómo se calcula', icon: 'info', body: el('div', { class: 'stack stack--tight small muted' }, notes.map(function (n) { return el('p', { text: n }); })) }));
    return out;
  }

  UOS.views.transcript = {
    nav: 'transcript',
    title: function () { return 'Expediente'; },
    render: function () {
      const st = S.settings();
      const t = C.transcript();
      const head = ui.pageHead({
        title: 'Expediente',
        subtitle: st.degreeName || 'Tus asignaturas aprobadas, de todos los cursos',
        actions: [
          S.subjects({ archived: false }).length ? ui.button('Cerrar el curso', { icon: 'flag', title: 'Pasar las aprobadas al expediente y arrastrar las suspendidas', onClick: function () { UOS.feature.course.open(); } }) : null,
          ui.button('Tus estudios', { icon: 'cap', onClick: openDegree }),
          ui.button('Pegar del expediente', { icon: 'list', onClick: openPaste }),
          ui.button('Añadir asignatura', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })
        ]
      });
      if (!t.count) {
        return el('div', { class: 'page' }, [head, UOS.feature.course.carriedCard(), ui.empty({
          icon: 'cap', title: 'Tu expediente está vacío',
          text: 'Apunta las asignaturas que ya has aprobado, con su nota y sus créditos: verás la media del expediente y cuántos créditos llevas. ' +
            'Puedes pegarlas todas de golpe desde la web de tu universidad. Las de este curso, cuando las apruebes, se pasan desde su página (Más acciones → Pasar al expediente).',
          actions: [
            ui.button('Pegar del expediente', { icon: 'list', onClick: openPaste }),
            ui.button('Añadir asignatura', { kind: 'primary', icon: 'plus', onClick: function () { openForm(); } })
          ]
        })]);
      }
      const stats = el('div', { class: 'stats' }, [
        stat('Media del expediente', 'award', t.avg != null ? f2(t.avg) : '—', t.avg != null ? 'ponderada por créditos' : 'sin notas con créditos'),
        stat('Créditos aprobados', 'flag', f1(t.credits), t.total ? 'de ' + f1(t.total) + ' ECTS' : 'ECTS'),
        stat('Asignaturas', 'book', t.count, [t.honors ? U.plural(t.honors, 'matrícula de honor', 'matrículas de honor') : '',
          t.recognized ? U.plural(t.recognized, 'reconocida', 'reconocidas') : ''].filter(Boolean).join(' · ') || 'aprobadas'),
        t.inProgress
          ? stat('En curso', 'clock', f1(t.inProgress), 'ECTS en asignaturas activas')
          : stat('Media sin ponderar', 'list', t.simple != null ? f2(t.simple) : '—', 'todas las notas cuentan igual')
      ]);
      // Filtro por convocatoria (solo si alguna tiene la convocatoria indicada)
      const anyCall = t.years.some(function (y) { return y.items.some(function (r) { return r.call; }); });
      if (!anyCall) callFilter = 'all';
      const counts = { all: 0, ord: 0, extra: 0 };
      t.years.forEach(function (y) { y.items.forEach(function (r) { counts.all++; if (counts[r.call] != null) counts[r.call]++; }); });
      const filter = anyCall ? el('div', { class: 'seg seg--tabs', role: 'tablist', 'aria-label': 'Convocatoria' }, [
        ['all', 'Todas'], ['ord', 'Ordinaria'], ['extra', 'Extraordinaria']
      ].map(function (x) {
        return el('button', {
          type: 'button', class: 'seg__btn' + (callFilter === x[0] ? ' is-on' : ''), role: 'tab', 'aria-selected': String(callFilter === x[0]),
          'data-focus-key': 'call-' + x[0], on: { click: function () { callFilter = x[0]; UOS.router.refresh(); } }
        }, [x[1], el('span', { class: 'seg__count', text: String(counts[x[0]]) })]);
      })) : null;
      const scoped = C.scopeOn();
      const years = callFilter === 'all' && !scoped ? t.years : t.years.map(function (y) {
        const items = y.items.filter(function (r) { return (callFilter === 'all' || r.call === callFilter) && C.inScope(r); });
        return Object.assign({}, y, { items: items, count: items.length, credits: items.reduce(function (a, r) { return a + (r.credits || 0); }, 0), avg: wAvg(items) });
      }).filter(function (y) { return y.items.length; });
      const modeTabs = el('div', { class: 'seg seg--tabs', role: 'tablist', 'aria-label': 'Vista del expediente' }, [['list', 'Por años'], ['table', 'Tabla'], ['map', 'Mapa de la carrera']].map(function (x) {
        return el('button', { type: 'button', class: 'seg__btn' + (listMode === x[0] ? ' is-on' : ''), role: 'tab', 'aria-selected': String(listMode === x[0]),
          'data-focus-key': 'mode-' + x[0], on: { click: function () { listMode = x[0]; UOS.router.refresh(); } } }, x[1]);
      }));
      if (listMode === 'map') {
        return el('div', { class: 'page' }, [head, stats, modeTabs, UOS.feature.career.careerMap()]);
      }
      if (listMode === 'table') {
        // La tabla, a todo el ancho: con la columna lateral no caben sus siete columnas.
        return el('div', { class: 'page' }, [head, stats, modeTabs, UOS.feature.scope.bar({ records: true }), filter,
          years.length ? recordsTable([].concat.apply([], years.map(function (y) { return y.items; })))
            : el('div', { class: 'card' }, ui.empty({ icon: 'sliders', title: 'Nada con este filtro', text: 'Cambia el filtro o pulsa «Ver todo».' }))]);
      }
      return el('div', { class: 'page' }, [head, stats, modeTabs, el('div', { class: 'overview' }, [
        el('div', { class: 'overview__main' }, [callFilter === 'all' && !scoped ? evolutionCard(t) : null, UOS.feature.scope.bar({ records: true }),
          scoped ? el('p', { class: 'small muted', text: 'Las cifras de arriba son de todo el expediente; la lista, solo de lo filtrado.' }) : null, filter]
          .concat(years.length ? years.map(yearCard) : [el('div', { class: 'card' }, ui.empty({ icon: 'sliders', title: 'Nada con este filtro', text: 'Cambia el filtro o pulsa «Ver todo».' }))])),
        el('div', { class: 'overview__side' }, sideCards(t))
      ])]);
    }
  };

  UOS.feature.transcript = { openForm, fromSubject, openPaste, openDegree, splitRows, guessRoles, headerRoles, build };
})();
