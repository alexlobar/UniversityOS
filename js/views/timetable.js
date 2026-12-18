/* University OS — pegar el horario de clases. Se copia de la web de la universidad
   (una lista «Lunes 10:00-12:00 Cálculo II Aula 2.4» o la tabla semanal con los
   días arriba y las horas a la izquierda) y se convierte en clases semanales del
   calendario, cada una con su asignatura. Todo se revisa antes de añadir. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const MAX_ROWS = 60;
  const WEEK = [1, 2, 3, 4, 5, 6, 0];     // lunes primero; el número es el de Date.getDay()
  const cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
  const DAY_OPTIONS = WEEK.map(function (d) { return { id: String(d), name: cap(U.WEEKDAYS[d]) }; });

  /* ── Leer el texto ───────────────────────────────────────── */

  const FULL_DAYS = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 0 };
  const SHORT_DAYS = { lun: 1, lu: 1, l: 1, mar: 2, ma: 2, m: 2, mie: 3, mi: 3, x: 3, jue: 4, ju: 4, j: 4, vie: 5, vi: 5, v: 5, sab: 6, sa: 6, s: 6, dom: 0, do: 0, d: 0 };
  const LETTERS = { L: 1, M: 2, X: 3, J: 4, V: 5, S: 6, D: 0 };

  const clean = function (t) { return U.norm(t).replace(/[.,;:()]/g, ''); };
  /** Un día escrito entero («lunes», «Miércoles») o abreviado de 3 letras («Lun», «mié.»). */
  function longDay(tok) {
    const t = clean(tok);
    if (FULL_DAYS[t] != null) return FULL_DAYS[t];
    return t.length === 3 && SHORT_DAYS[t] != null ? SHORT_DAYS[t] : null;
  }
  /** Al principio de la línea valen también las letras sueltas: «L», «X», «L-X», «LXV». */
  function leadDays(tok) {
    const ld = longDay(tok);
    if (ld != null) return [ld];
    const raw = tok.replace(/[.,;:]/g, '');
    if (/^[LMXJVSD](?:[-/+y]?[LMXJVSD]){0,6}$/.test(raw)) return raw.replace(/[-/+y]/g, '').split('').map(function (c) { return LETTERS[c]; });
    const t = clean(tok);
    return t.length === 2 && SHORT_DAYS[t] != null ? [SHORT_DAYS[t]] : null;   // «Lu», «Mi»… (una letra suelta, solo en mayúscula)
  }

  const TIME = '(\\d{1,2})(?:[:.h](\\d{2}))?\\s*h?';
  const RANGE_RE = new RegExp('(?:de\\s+)?\\b' + TIME + '\\s*(?:-|–|—|a|hasta)\\s*' + TIME + '(?!\\d)', 'i');
  const START_RE = /\b(\d{1,2})[:.h](\d{2})\b/;

  const hhmm = function (h, m) {
    const H = Number(h), M = Number(m || 0);
    return H >= 0 && H <= 23 && M >= 0 && M <= 59 ? String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0') : '';
  };
  /** { time, endTime, match } o null. Sin minutos («9-11») solo si parecen horas de clase. */
  function readTimes(text) {
    const r = RANGE_RE.exec(text);
    if (r) {
      const a = hhmm(r[1], r[2]), b = hhmm(r[3], r[4]);
      const bare = r[2] == null && r[4] == null;
      if (a && b && b > a && (!bare || (Number(r[1]) >= 7 && Number(r[3]) <= 23))) return { time: a, endTime: b, match: r[0] };
    }
    const s = START_RE.exec(text);
    if (s) { const a = hhmm(s[1], s[2]); if (a) return { time: a, endTime: '', match: s[0] }; }
    return null;
  }

  const PLACE_RE = /\b(?:aula|aulario|lab(?:oratorio)?|sala|seminario|edif(?:icio)?|despacho)\b\.?\s*[\w.\-/]*\d[\w.\-/]*|\b[A-Z]{0,3}-?\d{1,2}\.\d{1,3}\b/i;
  const KIND_RE = /\b(teor[ií]a|pr[aá]cticas?|laboratorio|seminario|problemas|tutor[ií]a)\b/i;

  /** Texto de una clase → { text (asignatura), place, title, kind }. */
  function splitText(text) {
    let t = ' ' + text + ' ';
    let place = '';
    const p = PLACE_RE.exec(t);
    if (p) { place = p[0].trim(); t = t.replace(p[0], ' '); }
    const k = KIND_RE.exec(t);
    const title = k ? cap(k[1].toLowerCase()) : '';
    const kind = k && /tutor/i.test(k[1]) ? 'tutoring' : 'class';
    t = t.replace(/[|·•\t]+/g, ' ').replace(/\s[-–—]\s/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[-–—,;:]+|[-–—,;:]+$/g, '').trim();
    return { text: t, place: place.slice(0, 160), title: title, kind: kind };
  }

  /** Una línea con días y horas: puede dar varias clases («L y X 10:00-12:00 …»). */
  function parseLine(line) {
    const times = readTimes(line);
    if (!times) return [];
    const toks = line.replace(times.match, ' ').split(/\s+/).filter(Boolean);
    const days = [];
    const used = new Set();
    toks.forEach(function (tok, i) { const d = longDay(tok); if (d != null) { days.push(d); used.add(i); } });
    if (!days.length) {
      for (let i = 0; i < toks.length; i++) {
        if (/^(y|e|,|-|\/)$/i.test(toks[i]) && days.length) { used.add(i); continue; }
        const ds = leadDays(toks[i]);
        if (!ds) break;
        days.push.apply(days, ds);
        used.add(i);
      }
    }
    if (!days.length) return [];
    const rest = splitText(toks.filter(function (t, i) { return !used.has(i); }).join(' '));
    return days.filter(function (d, i) { return days.indexOf(d) === i; }).map(function (d) {
      return Object.assign({ day: d, time: times.time, endTime: times.endTime, source: line.trim() }, rest);
    });
  }

  /** La tabla semanal: una fila con dos o más días y, debajo, la hora en la primera columna. */
  function parseGrid(lines) {
    const rows = lines.map(function (l) { return l.split('\t'); });
    const h = rows.findIndex(function (cells) { return cells.filter(function (c) { return longDay(c.trim()) != null; }).length >= 2; });
    if (h < 0) return null;
    const cols = {};
    rows[h].forEach(function (c, i) { const d = longDay(c.trim()); if (d != null) cols[i] = d; });
    const slots = [];
    const body = rows.slice(h + 1).map(function (cells) {
      const first = cells.slice(0, Math.max(1, Math.min.apply(null, Object.keys(cols).map(Number)))).join(' ');
      return { cells: cells, times: readTimes(first) };
    }).filter(function (r) { return r.times; });
    body.forEach(function (r, i) {
      const end = r.times.endTime || (body[i + 1] ? body[i + 1].times.time : '');
      Object.keys(cols).forEach(function (ci) {
        const txt = (r.cells[ci] || '').trim();
        if (!txt) return;
        const prev = slots.filter(function (x) { return x.day === cols[ci]; }).pop();
        // La misma clase en horas seguidas (celdas repetidas): una sola, más larga.
        if (prev && prev.source === txt && prev.endTime === r.times.time) { prev.endTime = end || prev.endTime; return; }
        slots.push(Object.assign({ day: cols[ci], time: r.times.time, endTime: end > r.times.time ? end : '', source: txt }, splitText(txt)));
      });
    });
    return slots;
  }

  function parse(text) {
    const lines = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    const grid = parseGrid(lines);
    const out = grid && grid.length ? grid : [].concat.apply([], lines.map(parseLine));
    return out.slice(0, MAX_ROWS);
  }

  /* ── Reconocer la asignatura ─────────────────────────────── */

  const STOP = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'a', 'al', 'para', 'por', 'con', 'i', 'ii', 'iii', 'iv']);
  const words = function (t) { return U.norm(t).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(function (w) { return w && !STOP.has(w); }); };

  /** La asignatura cuyo nombre (o código, o siglas) aparece en el texto. */
  function matchSubject(text, list) {
    const t = ' ' + U.norm(text).replace(/\s+/g, ' ') + ' ';
    const tw = new Set(words(text));
    let best = null, score = 0;
    list.forEach(function (s) {
      const name = U.norm(s.name).replace(/\s+/g, ' ').trim();
      const code = U.norm(s.code).trim();
      let sc = 0;
      if (code && code.length >= 3 && t.indexOf(code) > -1) sc = 1000 + code.length;
      else if (name && t.indexOf(name) > -1) sc = 500 + name.length;
      else {
        const w = words(s.name);
        const acr = w.map(function (x) { return x[0]; }).join('');
        const hits = w.filter(function (x) { return x.length >= 4 && tw.has(x); }).length;
        if (acr.length >= 2 && tw.has(acr)) sc = 300 + acr.length;
        else if (hits && hits >= Math.min(2, w.length)) sc = 100 + hits;
      }
      if (sc > score) { score = sc; best = s; }
    });
    return best;
  }

  /* ── Pantalla ────────────────────────────────────────────── */

  function firstOn(from, day) {
    let d = from;
    for (let i = 0; i < 7 && U.fromKey(d).getDay() !== day; i++) d = U.addDays(d, 1);
    return d;
  }

  function open() {
    const subjects = S.subjects({ archived: false });
    if (!subjects.length) { ui.toast('Primero crea tus asignaturas: así cada clase queda con la suya.'); return; }
    const subjectOpts = [{ id: '', name: 'Sin asignatura' }].concat(subjects.map(function (s) { return { id: s.id, name: s.name }; }));
    const holidays = new Set(S.events().filter(function (e) { return e.kind === 'holiday'; }).map(function (e) { return e.date; }));
    let rows = [];

    const area = el('textarea', { class: 'input textarea', rows: 6, maxlength: 20000, 'aria-label': 'Horario pegado',
      placeholder: 'Pega aquí tu horario. Por ejemplo:\nLunes 10:00-12:00 Cálculo II Aula 2.4\nX 9:00-11:00 Física (prácticas) Lab 1\n\nO copia la tabla semanal entera de la web de tu universidad.' });
    const listBox = el('div', { class: 'tt-list' });
    const period = ui.form([
      { name: 'from', label: 'Desde', type: 'date', required: true, width: 'half' },
      { name: 'until', label: 'Hasta (último día de clase)', type: 'date', required: true, width: 'half',
        validate: function (v, all) {
          if (!v || !all.from) return '';
          if (v < all.from) return 'Tiene que ser después del primer día.';
          return U.daysBetween(all.from, v) / 7 > 60 ? 'Como mucho 60 semanas.' : '';
        } },
      { name: 'skipHolidays', type: 'toggle', toggleLabel: 'Saltar los días no lectivos de tu calendario (' + holidays.size + ')' }
    ], { from: U.todayKey(), until: '', skipHolidays: true });
    if (!holidays.size) period.show('skipHolidays', false);

    function read() {
      const found = parse(area.value);
      rows = found.map(function (x) {
        const s = matchSubject(x.text, subjects);
        return { day: x.day, time: x.time, endTime: x.endTime, subjectId: s ? s.id : '', place: x.place, title: s ? x.title : (x.title ? x.title + ' · ' : '') + x.text, kind: x.kind, source: x.source };
      });
      paint();
      if (!rows.length) ui.toast('No he encontrado clases: cada una necesita un día y una hora (por ejemplo «Lunes 10:00-12:00 …»).', { type: 'error' });
    }

    function paint() {
      U.clear(listBox);
      if (!rows.length) return;
      const unknown = rows.filter(function (r) { return !r.subjectId; }).length;
      listBox.appendChild(el('p', { class: 'small muted', text: U.plural(rows.length, 'clase encontrada', 'clases encontradas') +
        (unknown ? ' · ' + U.plural(unknown, 'sin asignatura reconocida', 'sin asignatura reconocida') + ': elígela o se añadirá sin asignatura' : '') + '. Revisa y corrige lo que haga falta.' }));
      rows.forEach(function (r, i) {
        const day = el('select', { class: 'input select', 'aria-label': 'Día' }, DAY_OPTIONS.map(function (o) { return el('option', { value: o.id, text: o.name }); }));
        day.value = String(r.day);
        day.addEventListener('change', function () { r.day = Number(day.value); });
        const t1 = el('input', { class: 'input', type: 'time', value: r.time, 'aria-label': 'Empieza' });
        t1.addEventListener('change', function () { r.time = t1.value; });
        const t2 = el('input', { class: 'input', type: 'time', value: r.endTime, 'aria-label': 'Termina' });
        t2.addEventListener('change', function () { r.endTime = t2.value; });
        const sub = el('select', { class: 'input select', 'aria-label': 'Asignatura' }, subjectOpts.map(function (o) { return el('option', { value: o.id, text: o.name }); }));
        sub.value = r.subjectId;
        sub.addEventListener('change', function () { r.subjectId = sub.value; });
        const place = el('input', { class: 'input', value: r.place, maxlength: 160, placeholder: 'Lugar', 'aria-label': 'Lugar' });
        place.addEventListener('change', function () { r.place = place.value.trim(); });
        listBox.appendChild(el('div', { class: 'tt-row' }, [
          day, t1, t2, sub, place,
          ui.iconButton('trash', 'Quitar esta clase', function () { rows.splice(i, 1); paint(); }, { size: 'sm' }),
          r.source ? el('p', { class: 'tt-row__src', text: 'Pegado: ' + r.source }) : null
        ]));
      });
    }

    const add = function () {
      rows.push({ day: 1, time: '', endTime: '', subjectId: '', place: '', title: '', kind: 'class', source: '' });
      paint();
    };

    const m = ui.modal({
      title: 'Pegar el horario de clases', size: 'lg',
      body: el('div', { class: 'stack' }, [
        el('p', { class: 'muted', text: 'Copia tu horario de la web de la universidad y pégalo aquí. Cada clase se repetirá cada semana entre las dos fechas, con su asignatura: así el calendario y la asistencia saben cuántas clases hay.' }),
        area,
        el('div', { class: 'tt-actions' }, [
          ui.button('Leer el horario', { icon: 'refresh', kind: 'secondary', onClick: read }),
          ui.button('Añadir una a mano', { icon: 'plus', kind: 'ghost', onClick: add })
        ]),
        listBox,
        period.node
      ]),
      beforeClose: function () {
        return rows.length || area.value.trim() ? ui.confirm({ title: '¿Salir sin añadir el horario?', message: 'Lo pegado no se guarda.', confirmLabel: 'Salir', danger: true }) : true;
      },
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Añadir al calendario', kind: 'primary', primary: true, onClick: function () { return save(); } }]
    });

    function save() {
      if (!rows.length) { ui.toast('Primero pega el horario y pulsa «Leer el horario».', { type: 'error' }); return false; }
      const bad = rows.findIndex(function (r) { return !U.isTime(r.time) || (r.endTime && (!U.isTime(r.endTime) || r.endTime <= r.time)); });
      if (bad > -1) { ui.toast('Revisa las horas de la clase ' + (bad + 1) + ': falta la de inicio o la de fin es anterior.', { type: 'error' }); return false; }
      if (!period.validate()) return false;
      const p = period.get();
      const all = [];
      let skipped = 0;
      const existing = S.events().filter(function (e) { return e.kind === 'class' || e.kind === 'tutoring'; });
      rows.forEach(function (r) {
        // No se duplica una clase que ya estaba (misma asignatura, día y hora).
        const skip = new Set(p.skipHolidays ? holidays : []);
        existing.forEach(function (e) { if ((e.subjectId || '') === r.subjectId && e.time === r.time && U.fromKey(e.date).getDay() === r.day) { if (!skip.has(e.date)) skipped++; skip.add(e.date); } });
        const first = firstOn(p.from, r.day);
        if (first > p.until) return;
        all.push.apply(all, S.addEventSeries({
          kind: r.kind, subjectId: r.subjectId || null, title: r.subjectId ? r.title : r.title || 'Clase', date: first,
          time: r.time, endTime: r.endTime, place: r.place
        }, p.until, skip));
      });
      if (!all.length) { ui.toast('No se ha añadido ninguna clase: revisa las fechas' + (skipped ? ' (las que había ya estaban)' : '') + '.', { type: 'error' }); return false; }
      ui.toast(U.plural(all.length, 'clase añadida', 'clases añadidas') + ' al calendario' + (skipped ? '; ' + U.plural(skipped, 'ya estaba', 'ya estaban') : ''), {
        type: 'success', duration: 10000,
        action: { label: 'Deshacer', onClick: function () { S.deleteMany('events', all.map(function (e) { return e.id; })); } }
      });
      rows = [];
      area.value = '';
      m.close(true);
      return false;
    }
  }

  UOS.feature.timetable = { open, parse, matchSubject };
})();
