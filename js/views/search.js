/* University OS — búsqueda global (Ctrl K, o «/» fuera de un campo).
   Busca en asignaturas, temas, documentos, apuntes, evaluaciones y eventos,
   sin distinguir mayúsculas ni tildes. Todo en memoria: no sale nada del dispositivo. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const PER_GROUP = 6;
  let current = null;                      // modal abierto, para no abrir dos

  const subjectName = function (sid) { const s = S.subject(sid); return s ? s.name : ''; };
  const F = function () { return UOS.feature; };

  /** Lo buscable, con dónde va cada cosa. title pesa más que el resto del texto. */
  function index() {
    const out = [];
    S.subjects().forEach(function (s) {
      out.push({ group: 'Asignaturas', icon: 'book', color: U.colorHex(s.color), title: s.name,
        sub: [s.archived ? 'Archivada' : '', s.teacher, s.code].filter(Boolean).join(' · '),
        text: [s.code, s.teacher, s.teacherEmail, s.description].join(' '),
        go: function () { location.hash = UOS.router.subjectHref(s.id); } });
    });
    S.units().forEach(function (u) {
      const idx = S.units(u.subjectId).indexOf(u);
      out.push({ group: 'Temas', icon: 'list', title: u.title, sub: subjectName(u.subjectId) + ' · Tema ' + (idx + 1),
        text: subjectName(u.subjectId), go: function () { F().topics.openSheet(u.id); } });
    });
    S.documents().forEach(function (d) {
      const t = S.textOf(d.fileId);
      out.push({ group: 'Documentos', icon: 'file', title: d.name,
        sub: subjectName(d.subjectId) + ' · ' + U.nameOf(U.DOC_CATEGORIES, d.category) + (S.hasFile(d.fileId) ? '' : ' · falta el archivo'),
        text: subjectName(d.subjectId), body: t && t.text ? t : null,
        go: function (q) { F().documents.openViewer(d.id, { find: q }); } });
    });
    S.notes().forEach(function (n) {
      out.push({ group: 'Apuntes', icon: 'pen', title: n.title || 'Apunte sin título', sub: subjectName(n.subjectId),
        text: n.body, snippetFrom: n.body, go: function () { F().notes.openEditor(n.id); } });
    });
    S.assessments().forEach(function (a) {
      out.push({ group: 'Evaluaciones', icon: 'exam', title: a.title,
        sub: subjectName(a.subjectId) + ' · ' + (a.date ? U.fmtDate(a.date) : 'sin fecha') + (a.status === 'done' ? ' · hecha' : ''),
        text: [U.nameOf(U.ASSESSMENT_TYPES, a.type), a.place, a.notes].join(' '), go: function () { F().assessments.openForm(a.id); } });
    });
    // De una serie semanal solo sale el próximo día (o el último, si ya pasó toda).
    const today = U.todayKey(), series = new Map();
    S.events().forEach(function (e) {
      if (!e.seriesId) { out.push(eventItem(e, 0)); return; }
      const g = series.get(e.seriesId) || { list: [] };
      g.list.push(e);
      series.set(e.seriesId, g);
    });
    series.forEach(function (g) {
      const next = g.list.find(function (e) { return e.date >= today; }) || g.list[g.list.length - 1];
      out.push(eventItem(next, g.list.length));
    });
    return out;
  }
  function eventItem(e, n) {
    const C = F().calendar;
    return { group: 'Calendario', icon: 'calendar', title: C.eventTitle(e),
      sub: U.fmtDate(e.date) + (e.time ? ' · ' + e.time : '') + (n > 1 ? ' · cada semana' : '') + (e.subjectId ? ' · ' + subjectName(e.subjectId) : ''),
      text: [U.nameOf(U.EVENT_KINDS, e.kind), e.place, e.notes, subjectName(e.subjectId)].join(' '),
      go: function () { C.openEventForm(e.id); } };
  }

  /* El texto de los documentos, ya en minúsculas y sin tildes (se calcula una vez por texto). */
  const folded = new WeakMap();
  function foldOf(t) {
    let f = folded.get(t);
    if (f === undefined) { f = U.fold(t.text); folded.set(t, f); }
    return f;
  }

  /** Todas las palabras tienen que aparecer. Puntúa más si están en el título o al principio. */
  function search(q) {
    const words = U.norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    index().forEach(function (it) {
      const t = U.norm(it.title), rest = U.norm(it.sub + ' ' + (it.text || ''));
      let score = 0, inBody = false;
      for (const w of words) {
        const ti = t.indexOf(w);
        if (ti > -1) score += ti === 0 ? 6 : (t.charAt(ti - 1) === ' ' ? 4 : 3);
        else if (rest.indexOf(w) > -1) score += 1;
        else if (it.body && foldOf(it.body).indexOf(w) > -1) { score += 1; inBody = true; }
        else return;
      }
      const hit = Object.assign({ score: score, snippet: it.snippetFrom ? snippet(it.snippetFrom, words) : '' }, it);
      if (inBody) {
        const b = bodySnippet(it.body, words);
        hit.snippet = b.text;
        if (b.part) hit.sub = b.part + ' · ' + it.sub;
      }
      hits.push(hit);
    });
    return hits.sort(function (a, b) { return b.score - a.score || a.title.localeCompare(b.title, 'es'); });
  }

  /** Trozo del texto de un documento alrededor de la primera palabra, y en qué diapositiva está. */
  function bodySnippet(t, words) {
    const f = foldOf(t);
    let at = -1;
    words.forEach(function (w) { const i = f.indexOf(w); if (i > -1 && (at < 0 || i < at)) at = i; });
    if (at < 0) return { text: '', part: '' };
    let part = '';
    (t.parts || []).forEach(function (p) { if (p.start <= at) part = p.label; });
    const from = Math.max(0, at - 50);
    const end = Math.min(t.text.length, at + 90);
    return { text: (from ? '…' : '') + t.text.slice(from, end).replace(/\s+/g, ' ').trim() + (end < t.text.length ? '…' : ''), part: part };
  }

  /** Trozo del texto alrededor de la primera palabra encontrada (para apuntes). */
  function snippet(text, words) {
    const n = U.norm(text);
    let at = -1;
    words.forEach(function (w) { const i = n.indexOf(w); if (i > -1 && (at < 0 || i < at)) at = i; });
    if (at < 0) return '';
    const from = Math.max(0, at - 40);
    return (from ? '…' : '') + text.slice(from, at + 80).replace(/\s+/g, ' ').trim() + (at + 80 < text.length ? '…' : '');
  }

  function open() {
    if (current) { const inp = current.box.querySelector('.search__input'); if (inp) inp.focus(); return; }
    let results = [], active = 0, flat = [];
    const input = el('input', {
      type: 'search', class: 'input search__input', placeholder: 'Buscar asignaturas, temas, apuntes, exámenes…',
      autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Buscar', autofocus: true,
      'aria-controls': 'searchResults', 'aria-autocomplete': 'list'
    });
    const list = el('div', { class: 'search__results', id: 'searchResults', role: 'listbox', 'aria-label': 'Resultados' });

    function paint() {
      const q = input.value.trim();
      const words = U.norm(q).split(/\s+/).filter(Boolean);
      results = q ? search(q) : [];
      U.clear(list);
      flat = [];
      if (!q) {
        list.appendChild(el('p', { class: 'search__hint muted', text: 'Escribe para buscar. Flechas para moverte, Intro para abrir, Esc para cerrar.' }));
        const st = UOS.extract.status();
        if (st.readable) {
          list.appendChild(el('p', { class: 'search__hint muted', text: 'También busca dentro de ' +
            (st.done === st.readable ? (st.done === 1 ? 'tu documento de Word, PowerPoint, Excel o texto' : 'tus ' + st.done + ' documentos de Word, PowerPoint, Excel o texto')
              : st.done + ' de ' + U.plural(st.readable, 'documento', 'documentos') + ' de Word, PowerPoint, Excel o texto' +
                (st.withFile > st.done + st.failed ? ' (leyendo el resto…)' : '')) +
            '. Los PDF, solo por el nombre.' }));
        }
        return;
      }
      if (!results.length) {
        list.appendChild(el('p', { class: 'search__hint muted', text: 'Nada coincide con «' + q + '».' }));
        return;
      }
      const groups = [];
      results.forEach(function (r) {
        let g = groups.find(function (x) { return x.name === r.group; });
        if (!g) { g = { name: r.group, items: [], best: r.score }; groups.push(g); }
        g.items.push(r);
      });
      groups.forEach(function (g) {
        list.appendChild(el('p', { class: 'search__group', text: g.name + (g.items.length > PER_GROUP ? ' · ' + PER_GROUP + ' de ' + g.items.length : '') }));
        g.items.slice(0, PER_GROUP).forEach(function (r) {
          const i = flat.length;
          flat.push(r);
          list.appendChild(el('button', {
            type: 'button', role: 'option', class: 'search__item', id: 'sr-' + i, 'aria-selected': 'false', tabindex: '-1',
            on: { click: function () { choose(i); }, mousemove: function () { if (active !== i) setActive(i); } }
          }, [
            el('span', { class: 'search__icon', style: r.color ? { '--c': r.color } : null }, r.color ? ui.dot(r.color) : I.get(r.icon, 15)),
            el('span', { class: 'search__main' }, [
              el('span', { class: 'search__title', text: r.title }),
              r.snippet ? el('span', { class: 'search__sub' }, U.markText(r.snippet, words, 6)) : el('span', { class: 'search__sub', text: r.sub })
            ]),
            r.snippet ? el('span', { class: 'search__where', text: r.sub }) : null
          ]));
        });
      });
      setActive(0);
    }

    function setActive(i) {
      if (!flat.length) return;
      active = (i + flat.length) % flat.length;
      list.querySelectorAll('.search__item').forEach(function (b, j) {
        const on = j === active;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
        if (on) { input.setAttribute('aria-activedescendant', b.id); b.scrollIntoView({ block: 'nearest' }); }
      });
    }

    function choose(i) {
      const r = flat[i];
      if (!r) return;
      const q = input.value.trim();
      m.close(true);
      setTimeout(function () { r.go(q); }, 0);
    }

    input.addEventListener('input', paint);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); setActive(active + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); setActive(active - 1); }
      else if (ev.key === 'Enter') { ev.preventDefault(); choose(active); }
    });

    const m = ui.modal({
      title: 'Buscar', size: 'md', className: 'search',
      body: el('div', { class: 'search__box' }, [el('div', { class: 'search__field' }, [I.get('search', 17), input]), list]),
      onClose: function () { current = null; }
    });
    current = m;
    paint();
    input.focus();                         // ya, sin esperar al siguiente fotograma: lo tecleado justo después no se pierde
    // El texto de los documentos se carga aparte: si llega con esto abierto, se repinta.
    let textsIn = false;
    S.loadTexts().then(function () { if (!textsIn && current === m) { textsIn = true; paint(); } });
  }

  // Atajos: Ctrl/Cmd + K en cualquier sitio; «/» cuando no se está escribiendo.
  document.addEventListener('keydown', function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === 'k' || ev.key === 'K')) {
      ev.preventDefault();
      open();
      return;
    }
    if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      const t = ev.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.body.classList.contains('has-modal')) return;
      ev.preventDefault();
      open();
    }
  });
  const btn = document.getElementById('searchBtn');
  if (btn) btn.addEventListener('click', open);

  UOS.feature.search = { open: open, search: search };
})();
