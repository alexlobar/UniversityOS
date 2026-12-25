/* University OS — lo común de las tablas de Asignaturas, Evaluaciones y Expediente:
   elegir columnas, copiarlas para Excel, editar en la propia tabla y marcar varias
   filas. Cada pantalla dice qué columnas tiene y cuáles se editan. */
(function () {
  'use strict';

  const U = UOS.utils, S = UOS.store, ui = UOS.ui, I = UOS.icons, el = U.el;
  UOS.feature = UOS.feature || {};

  /* Lo que se está haciendo en cada tabla: { edit, order, undo, select, sel }. Solo en
     memoria, y se olvida al cambiar de pantalla. */
  let modes = {};
  const mode = function (key) { return modes[key] || (modes[key] = { edit: false, order: null, undo: [], select: false, sel: new Set() }); };
  window.addEventListener('hashchange', function () { modes = {}; });

  const refresh = function () { UOS.router.refresh(); };
  const GET = { subjects: S.subject, assessments: S.assessment, records: S.record };

  /* ── Columnas ────────────────────────────────────────────── */

  /** Columnas a la vista: las elegidas o, si no se ha tocado, todas menos las marcadas con off. */
  function visible(key, cols) {
    const chosen = S.settings().tableCols[key];
    return cols.filter(function (c, i) { return i === 0 || (chosen ? chosen.indexOf(c.key) > -1 : !c.off); });
  }

  function setCols(key, list) {
    const all = Object.assign({}, S.settings().tableCols);
    if (list) all[key] = list; else delete all[key];
    S.updateSettings({ tableCols: all });
  }

  function openColumns(key, cols) {
    const rest = cols.slice(1);
    const form = ui.form([
      { name: 'cols', type: 'checklist', options: rest.map(function (c) { return { id: c.key, name: c.long || c.label }; }),
        hint: '«' + cols[0].label + '» sale siempre. Lo que elijas se recuerda en este dispositivo.' }
    ], { cols: visible(key, cols).slice(1).map(function (c) { return c.key; }) });
    ui.modal({
      title: 'Columnas de la tabla', size: 'sm', body: form.node,
      actions: [
        { label: 'Las de siempre', kind: 'ghost', onClick: function () { setCols(key, null); } },
        { spacer: true },
        { label: 'Cancelar', kind: 'ghost' },
        { label: 'Guardar', kind: 'primary', primary: true, onClick: function () { setCols(key, form.get().cols); } }
      ]
    });
  }

  /* ── Copiar ──────────────────────────────────────────────── */

  /** Texto de una celda: el de la columna (text) o el que se ve. Sin saltos ni tabuladores: romperían las filas. */
  function cellText(c, r) {
    const t = c.text ? c.text(r) : el('td', null, c.cell(r)).textContent;
    return String(t == null || t === '—' ? '' : t).replace(/\s+/g, ' ').trim();
  }

  /** La tabla como texto separado por tabuladores: Excel y Hojas de cálculo la reparten en celdas. */
  function toText(cols, rows) {
    return [cols.map(function (c) { return c.long || c.label; }).join('\t')]
      .concat(rows.map(function (r) { return cols.map(function (c) { return cellText(c, r); }).join('\t'); })).join('\r\n');
  }

  async function toClipboard(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* sin permiso: se intenta a la antigua */ }
    const box = el('textarea', { 'aria-hidden': 'true', style: { position: 'fixed', top: '0', opacity: '0' } });
    box.value = text;
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    box.remove();
    return ok;
  }

  async function copy(cols, rows) {
    const ok = await toClipboard(toText(cols, rows));
    ui.toast(ok ? 'Tabla copiada: ' + U.plural(rows.length, 'fila', 'filas') + ' y ' + U.plural(cols.length, 'columna', 'columnas') + '. Pégala en Excel.'
      : 'El navegador no ha dejado copiar la tabla.', { type: ok ? 'success' : 'error' });
  }

  /* ── Editar en la tabla ──────────────────────────────────── */

  /** Guarda un cambio y apunta lo que había, para «Deshacer». col: colección del registro. */
  function commit(key, col, id, save) {
    const before = GET[col](id);
    if (!before) return;
    save();
    const after = GET[col](id);
    if (after && after !== before) mode(key).undo.push({ col: col, before: before, after: after.updatedAt });
  }

  function undoLast(key) {
    const st = mode(key);
    const x = st.undo.pop();
    if (!x) return;
    const cur = GET[x.col](x.before.id);
    if (!cur || cur.updatedAt !== x.after) { ui.toast('Ese dato ha cambiado después en otro sitio: no se deshace.'); refresh(); return; }
    const now = Date.now();
    // El cambio anterior del mismo registro acababa justo en lo que se recupera ahora.
    st.undo.forEach(function (y) { if (y.before.id === x.before.id && y.after === x.before.updatedAt) y.after = now; });
    S.restore(x.col, Object.assign({}, x.before, { updatedAt: now }));
    refresh();
  }

  /** Intro pasa a la misma columna de la fila de abajo, como en una hoja de cálculo. */
  function nextRow(ev) {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const tr = ev.target.closest('tr');
    let next = tr && tr.nextElementSibling;
    while (next) {
      const f = next.querySelector('[data-col="' + ev.target.dataset.col + '"]');
      if (f) { f.focus(); if (f.select) f.select(); return; }
      next = next.nextElementSibling;
    }
    ev.target.blur();
  }

  function field(tag, key, col, r, o, attrs) {
    return el(tag, Object.assign({ class: 'input cell-in' + (o.cls ? ' ' + o.cls : ''), title: o.title || null, 'aria-label': o.label,
      'data-col': col, 'data-focus-key': key + '-e-' + col + '-' + r.id, on: { keydown: nextRow } }, attrs || {}));
  }

  /** o: { value, min, max, label, placeholder, title, save(v) }. Vacío = sin dato (salvo con o.required). */
  function numberCell(key, col, r, o) {
    const shown = o.value == null ? '' : String(o.value).replace('.', ',');
    const inp = field('input', key, col, r, o, { type: 'text', inputmode: 'decimal', placeholder: o.placeholder || '—' });
    inp.value = shown;
    inp.addEventListener('change', function () {
      const t = inp.value.replace(',', '.').trim();
      const v = t === '' ? null : Number(t);
      if (v === o.value) return;
      if (v == null ? o.required : !(v >= o.min && v <= o.max)) {
        ui.toast(o.label + ': tiene que ir de ' + U.fmtNum(o.min) + ' a ' + U.fmtNum(o.max) + '. Se queda como estaba.', { type: 'error' });
        inp.value = shown;
        return;
      }
      o.save(v);
    });
    return inp;
  }

  function selectCell(key, col, r, o) {
    const sel = field('select', key, col, r, Object.assign({ cls: 'select' }, o));
    o.options.forEach(function (x) { sel.appendChild(el('option', { value: x.id, text: x.name })); });
    sel.value = o.value;
    sel.addEventListener('change', function () { o.save(sel.value); });
    return sel;
  }

  function dateCell(key, col, r, o) {
    const inp = field('input', key, col, r, o, { type: 'date' });
    inp.value = o.value || '';
    // La fecha se escribe a trozos: se guarda al salir de la celda, no a medias.
    inp.addEventListener('blur', function () { if (!inp.validity.badInput && inp.value !== (o.value || '')) o.save(inp.value); });
    return inp;
  }

  /* ── Marcar varias ───────────────────────────────────────── */

  function startSelect(key) {
    const st = mode(key);
    st.edit = false; st.select = true; st.sel = new Set();
    refresh();
  }
  function stopSelect(key) { const st = mode(key); st.select = false; st.sel = new Set(); refresh(); }

  function selectBar(key, rows, actions) {
    const st = mode(key);
    const ids = new Set(rows.map(function (r) { return r.id; }));
    st.sel.forEach(function (id) { if (!ids.has(id)) st.sel.delete(id); });      // lo que ya no se ve no se cambia
    const n = st.sel.size, all = n === rows.length;
    return el('div', { class: 'pick-bar', role: 'group', 'aria-label': 'Filas marcadas' }, [
      el('strong', { 'aria-live': 'polite', text: n ? U.plural(n, 'marcada', 'marcadas') : 'Marca las filas que quieras cambiar' }),
      ui.button(all ? 'Ninguna' : 'Todas', { size: 'sm', kind: 'ghost', focusKey: key + '-pick-all', onClick: function () {
        st.sel = all ? new Set() : new Set(ids); refresh();
      } }),
      el('span', { class: 'toolbar__spacer' }),
      actions.map(function (a) {
        return ui.button(a.label, { size: 'sm', icon: a.icon, kind: a.kind || 'secondary', disabled: !n, onClick: function () {
          const picked = Array.from(st.sel);
          stopSelect(key);
          a.run(picked);
        } });
      }),
      ui.button('Cancelar', { size: 'sm', kind: 'ghost', onClick: function () { stopSelect(key); } })
    ]);
  }

  /* ── La tabla con sus herramientas ───────────────────────── */

  /**
   * o: { key, table: lo de ui.sortTable, edit: { columna: function (r) → celda }, pick: [{ label, icon, kind, run(ids) }] }
   * Cada columna puede llevar además off (oculta de entrada), keep (se sigue viendo al editar), long (nombre largo) y text(r) (para copiar).
   */
  function view(o) {
    const st = mode(o.key);
    const cols = visible(o.key, o.table.cols);
    const canEdit = !!o.edit && cols.some(function (c) { return o.edit[c.key]; });
    if (!canEdit) st.edit = false;
    const t = Object.assign({}, o.table, { cols: cols });
    const rows = ui.sortRows(t);
    if (st.edit) {
      // Mientras se edita, las filas no se mueven aunque cambie el dato por el que se ordena.
      if (!st.order) st.order = rows.map(function (r) { return r.id; });
      t.order = st.order;
      t.plain = true;
      // A la vista, solo lo que se puede cambiar (y lo que se marca con keep): así cabe sin deslizar.
      t.cols = cols.filter(function (c, i) { return i === 0 || c.keep || o.edit[c.key]; }).map(function (c) { return o.edit[c.key] ? Object.assign({}, c, { cell: o.edit[c.key] }) : c; });
    }
    if (st.select) {
      const flip = function (r) { if (st.sel.has(r.id)) st.sel.delete(r.id); else st.sel.add(r.id); refresh(); };
      t.onOpen = flip;
      t.verb = 'Marcar';
      t.picked = function (r) { return st.sel.has(r.id); };
      t.lead = function (r) {
        return el('span', { class: 'check check--cell' + (st.sel.has(r.id) ? ' is-on' : ''), role: 'checkbox', 'aria-checked': String(st.sel.has(r.id)), 'aria-label': 'Marcar ' + o.table.name(r) },
          el('span', { class: 'check__box' }, I.get('check', 12)));
      };
    }
    const bar = st.select ? selectBar(o.key, o.table.rows, o.pick || []) : el('div', { class: 'table-tools' }, [
      st.edit ? el('span', { class: 'small muted', text: 'Cada cambio se guarda al salir de la celda. Intro baja a la siguiente.' }) : null,
      el('span', { class: 'toolbar__spacer' }),
      st.edit && st.undo.length ? ui.button('Deshacer (' + st.undo.length + ')', { size: 'sm', kind: 'ghost', icon: 'refresh', focusKey: o.key + '-undo', onClick: function () { undoLast(o.key); } }) : null,
      st.edit ? null : ui.button('Columnas', { size: 'sm', kind: 'ghost', icon: 'columns', focusKey: o.key + '-cols', onClick: function () { openColumns(o.key, o.table.cols); } }),
      st.edit ? null : ui.button('Copiar', { size: 'sm', kind: 'ghost', icon: 'sheet', title: 'Copiar la tabla para pegarla en Excel', focusKey: o.key + '-copy', onClick: function () { copy(cols, rows); } }),
      o.pick && !st.edit ? ui.button('Marcar varias', { size: 'sm', kind: 'ghost', icon: 'check', focusKey: o.key + '-pick', onClick: function () { startSelect(o.key); } }) : null,
      canEdit ? ui.button(st.edit ? 'Hecho' : 'Editar', { size: 'sm', kind: st.edit ? 'primary' : 'ghost', icon: st.edit ? 'check' : 'edit', focusKey: o.key + '-edit',
        title: st.edit ? 'Terminar de editar' : 'Cambiar datos en la propia tabla', onClick: function () { st.edit = !st.edit; st.order = null; st.undo = []; refresh(); } }) : null
    ]);
    return el('div', { class: 'tview' + (st.edit ? ' is-editing' : '') }, [bar, ui.sortTable(t)]);
  }

  const LEVELS = U.LEVELS.map(function (x) { return { id: x.id, name: x.id ? x.name.replace(' curso', '') : '—' }; });
  const SEMESTERS = U.SEMESTERS.map(function (x) { return { id: x.id, name: ui.SEM_SHORT[x.id] || '—' }; });

  UOS.feature.tables = {
    LEVELS, SEMESTERS,                    // nombres cortos, para las celdas
    view, commit, numberCell, selectCell, dateCell, startSelect, toText,
    selecting: function (key) { return !!modes[key] && modes[key].select; }
  };
})();
