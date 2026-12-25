/* University OS — notas de una asignatura según su guía docente: el sistema de
   evaluación (bloques con peso y nota mínima), la nota que llevas y la
   calculadora de lo que necesitas. Solo cuenta lo calificado: lo pendiente
   solo tiene nota si la supones tú, y lo supuesto no se guarda. */
(function () {
  'use strict';

  const U = UOS.utils, S = UOS.store, C = UOS.calc, ui = UOS.ui, I = UOS.icons, el = U.el;
  UOS.feature = UOS.feature || {};

  const sims = {};                          // por asignatura: { idDeBloque: nota supuesta } (solo en memoria)
  const fmt = function (n) { return U.fmtNum(n, 2); };
  const pct = function (n) { return U.fmtNum(n, 1) + ' %'; };
  const num = function (v) {
    const t = String(v == null ? '' : v).replace(',', '.').trim();
    return t === '' ? null : Number(t);
  };

  /* ── Pegar de la guía ────────────────────────────────────────
     Una línea por bloque con su porcentaje; si dice «mínimo 4», también el mínimo.
     «Examen final: 60 % (nota mínima 4)» → { Examen final, 60, 4 } */
  const MIN_RE = /(?:nota\s+|con\s+(?:una?\s+)?)?\bm[ií]n(?:imo|ima|\.)?(?=[\s.:]|$)(?:\s+de)?[^0-9%\n]{0,20}?(\d{1,2}(?:[.,]\d+)?)(?!\s*%)/i;

  function parseGuide(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      const p = line.match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);
      if (!p) return;
      const weight = Number(p[1].replace(',', '.'));
      if (!(weight >= 0 && weight <= 100)) return;
      let rest = line.replace(p[0], ' ');
      const m = rest.match(MIN_RE);
      let minGrade = m ? Number(m[1].replace(',', '.')) : null;
      if (minGrade != null && !(minGrade >= 0 && minGrade <= 10)) minGrade = null;
      if (m) rest = rest.replace(m[0], ' ');
      const name = rest.replace(/[()[\]]/g, ' ')
        .replace(/^[\s\-–—•·*]*(?:\d{1,2}[.)]\s+)?/, '')
        .replace(/[\s:\-–—·,;.]+$/, '')
        .replace(/\s{2,}/g, ' ').trim();
      out.push({ name: name.slice(0, 80) || 'Bloque', weight: weight, minGrade: minGrade });
    });
    return out;
  }

  /* ── Editor del sistema de evaluación ────────────────────── */

  function openEditor(sid) {
    const s = S.subject(sid);
    if (!s) return;
    const direct = new Map(s.evaluation.map(function (c) { return [c.id, c]; }));
    const list = el('div', { class: 'evedit__list' });
    const sumNode = el('p', { class: 'evedit__sum' });
    const error = el('p', { class: 'evedit__error', hidden: true, role: 'alert' });
    const blank = function () { return { id: U.uid(), name: '', weight: null, minGrade: null }; };

    function rowNode(r) {
      const name = el('input', { class: 'input', type: 'text', maxlength: 80, placeholder: 'Ej. Examen final', 'aria-label': 'Nombre del bloque' });
      name.value = r.name || '';
      const weight = el('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '%', 'aria-label': 'Peso en la nota (%)' });
      weight.value = r.weight == null ? '' : String(r.weight).replace('.', ',');
      const min = el('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '—', 'aria-label': 'Nota mínima sobre 10 (opcional)' });
      min.value = r.minGrade == null ? '' : String(r.minGrade).replace('.', ',');
      const node = el('div', { class: 'evrow-edit', 'data-id': r.id }, [name, weight, min,
        ui.iconButton('trash', 'Quitar este bloque', function () {
          node.remove();
          if (!list.children.length) list.appendChild(rowNode(blank()));
          update();
        })]);
      return node;
    }

    function read() {
      return Array.from(list.children).map(function (n) {
        const inp = n.querySelectorAll('input');
        return { id: n.getAttribute('data-id'), name: inp[0].value.trim(), weight: num(inp[1].value), minGrade: num(inp[2].value) };
      });
    }
    function isEmpty(r) { return !r.name && r.weight == null && r.minGrade == null; }

    function update() {
      const total = read().reduce(function (n, r) { return n + (r.weight > 0 ? r.weight : 0); }, 0);
      const ok = Math.abs(total - 100) < 0.01;
      sumNode.textContent = 'Suma: ' + pct(total) + (ok ? '' : ' · tiene que sumar 100 % para calcular la nota final');
      sumNode.classList.toggle('is-off', !ok);
    }

    (s.evaluation.length ? s.evaluation : [blank()]).forEach(function (r) { list.appendChild(rowNode(r)); });
    list.addEventListener('input', function () { error.hidden = true; update(); });

    const paste = el('textarea', { class: 'input textarea', rows: 4, placeholder: 'Examen final: 60 % (nota mínima 4)\nPrácticas de laboratorio 25 %\nTrabajo en grupo 15 %' });
    const pasteMsg = el('p', { class: 'field__hint' }, 'Una línea por bloque, con su porcentaje. Si pone «mínimo», también se apunta.');
    const pasteBox = el('details', { class: 'evedit__paste' }, [
      el('summary', { text: 'Pegar de la guía docente' }),
      paste, pasteMsg,
      ui.button('Añadir estos bloques', { size: 'sm', icon: 'plus', onClick: function () {
        const found = parseGuide(paste.value);
        if (!found.length) { pasteMsg.textContent = 'No encuentro ningún porcentaje. Escribe cada bloque en una línea con su %, por ejemplo «Examen final 60 % (mínimo 4)».'; return; }
        Array.from(list.children).forEach(function (n, i) { if (isEmpty(read()[i])) n.dataset.drop = '1'; });
        Array.from(list.querySelectorAll('[data-drop]')).forEach(function (n) { n.remove(); });
        found.forEach(function (r) { list.appendChild(rowNode(Object.assign(blank(), r))); });
        paste.value = '';
        pasteMsg.textContent = U.plural(found.length, 'bloque añadido', 'bloques añadidos') + '. Revisa los nombres antes de guardar.';
        update();
      } })
    ]);
    if (!s.evaluation.length) pasteBox.open = true;

    /** Bloques, pesos y mínimos de otra asignatura: los que se llaman igual se actualizan; los demás se añaden. */
    function useScheme(src) {
      Array.from(list.children).filter(function (n, i) { return isEmpty(read()[i]); }).map(function (n) { return n; }).forEach(function (n) { n.dataset.drop = '1'; });
      Array.from(list.querySelectorAll('[data-drop]')).forEach(function (n) { n.remove(); });
      src.evaluation.forEach(function (c) {
        const i = read().findIndex(function (r) { return U.norm(r.name) === U.norm(c.name); });
        const fresh = rowNode(Object.assign(blank(), { name: c.name, weight: c.weight, minGrade: c.minGrade }));
        if (i < 0) { list.appendChild(fresh); return; }
        const inp = list.children[i].querySelectorAll('input'), from = fresh.querySelectorAll('input');
        inp[1].value = from[1].value; inp[2].value = from[2].value;
      });
      error.hidden = true;
      update();
    }

    const notes = el('textarea', { class: 'input textarea', rows: 3, maxlength: 2000,
      placeholder: 'Ej. Si no se llega al 4 en el examen, la nota final es la del examen. El trabajo no se recupera.' });
    notes.value = s.evaluationNotes || '';

    const body = el('div', { class: 'evedit' }, [
      el('p', { class: 'muted small', text: 'Cómo se reparte la nota según la guía docente. Las notas van sobre 10; el mínimo es opcional (la nota que exige ese bloque para aprobar).' }),
      el('div', { class: 'evedit__head', 'aria-hidden': 'true' }, [el('span', { text: 'Bloque' }), el('span', { text: 'Peso %' }), el('span', { text: 'Mínimo' }), el('span')]),
      list,
      el('div', { class: 'btn-row' }, [
        ui.button('Añadir bloque', { size: 'sm', icon: 'plus', onClick: function () {
          const n = rowNode(blank()); list.appendChild(n); n.querySelector('input').focus(); update();
        } }),
        UOS.feature.averages.schemeButton(sid, useScheme),
        sumNode
      ]),
      error,
      pasteBox,
      el('div', { class: 'field' }, [el('label', { class: 'field__label', text: 'Otras reglas de la guía' }), notes,
        el('p', { class: 'field__hint', text: 'Lo que la app no calcula: se enseña junto a tu nota para tenerlo presente.' })])
    ]);
    update();
    const initial = JSON.stringify([read(), notes.value]);

    async function save() {
      const keep = [];
      let msg = '';
      read().forEach(function (r, i) {
        if (msg || isEmpty(r)) return;
        if (!r.name) msg = 'Al bloque ' + (i + 1) + ' le falta el nombre.';
        else if (r.weight == null || !(r.weight >= 0 && r.weight <= 100)) msg = '«' + r.name + '»: el peso tiene que ir de 0 a 100 %.';
        else if (r.minGrade != null && !(r.minGrade >= 0 && r.minGrade <= 10)) msg = '«' + r.name + '»: la nota mínima tiene que ir de 0 a 10.';
        else keep.push(Object.assign({ grade: null }, direct.get(r.id), { id: r.id, name: r.name, weight: r.weight, minGrade: r.minGrade }));
      });
      if (msg) { error.textContent = msg; error.hidden = false; return false; }
      const cur = S.subject(sid);
      if (!cur) return true;
      const affected = cur.evaluation
        .filter(function (c) { return !keep.some(function (k) { return k.id === c.id; }); })
        .map(function (c) { return { c: c, n: S.assessments(sid).filter(function (a) { return a.componentId === c.id; }).length }; })
        .filter(function (x) { return x.n; });
      if (affected.length) {
        const ok = await ui.confirm({
          title: '¿Quitar bloques con evaluaciones?',
          message: 'Sus evaluaciones no se borran: se quedan sin bloque y no cuentan en la nota hasta que les elijas otro.',
          details: affected.map(function (x) { return '«' + x.c.name + '»: ' + U.plural(x.n, 'evaluación', 'evaluaciones'); }),
          confirmLabel: 'Quitar'
        });
        if (!ok) return false;
      }
      S.saveSubject({ id: sid, evaluation: keep, evaluationNotes: notes.value });
      ui.toast('Sistema de evaluación guardado', { type: 'success' });
      return true;
    }

    const m = ui.modal({
      title: 'Sistema de evaluación', subtitle: s.name, body: body,
      beforeClose: UOS.feature.subjects.discardGuard({ isDirty: function () { return JSON.stringify([read(), notes.value]) !== initial; } }),
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }]
    });
    body.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && list.contains(ev.target)) {
        ev.preventDefault();
        save().then(function (ok) { if (ok) m.close(true); });
      }
    });
  }

  /** Nota directa de un bloque sin evaluaciones en la app (participación, asistencia…). */
  function openDirect(sid, cid) {
    const s = S.subject(sid);
    const c = s && s.evaluation.find(function (x) { return x.id === cid; });
    if (!c) return;
    const form = ui.form([
      { name: 'grade', label: 'Nota (sobre 10)', type: 'number', min: 0, max: 10, step: 0.01, inputmode: 'decimal', autofocus: true,
        hint: c.fixed ? 'Puesta a mano: cuenta esta aunque el bloque tenga evaluaciones. Si la quitas, se calcula con ellas.' : 'Para lo que no tiene examen ni entrega en la app, como la participación.' },
      c.log.length ? { type: 'heading', label: 'Notas anteriores',
        hint: c.log.slice().reverse().map(function (h) { return fmt(h.g) + ' (cambiada ' + U.fmtStamp(h.at) + ')'; }).join(' · ') } : null
    ], { grade: c.grade }, { onSubmit: function () { if (save()) m.close(true); } });
    function setGrade(g) {
      const cur = S.subject(sid);
      if (!cur) return;
      S.saveSubject({ id: sid, evaluation: cur.evaluation.map(function (x) { return x.id === cid ? Object.assign({}, x, { grade: g, kept: x.kept && g === x.grade }) : x; }) });
    }
    function save() {
      if (!form.validate()) return false;
      setGrade(form.get().grade);
      return true;
    }
    const m = ui.modal({
      title: c.name, subtitle: s.name + ' · ' + pct(c.weight || 0) + ' de la nota', size: 'sm', body: form.node,
      actions: [
        c.grade != null ? { label: 'Quitar nota', kind: 'danger-ghost', onClick: function () { setGrade(null); } } : null,
        { spacer: true },
        { label: 'Cancelar', kind: 'ghost' },
        { label: 'Guardar', kind: 'primary', primary: true, onClick: save }
      ].filter(Boolean)
    });
  }

  /* ── Piezas de la pestaña ────────────────────────────────── */

  function meter(fraction, label) {
    return el('div', { class: 'meter', role: 'img', 'aria-label': label },
      el('div', { class: 'meter__fill', style: { width: Math.round(Math.max(0, Math.min(1, fraction)) * 1000) / 10 + '%' } }));
  }

  function failText(list) {
    return list.map(function (c) { return '«' + c.name + '» (mínimo ' + fmt(c.minGrade) + ')'; }).join(', ');
  }

  /** Tu objetivo de nota en esta asignatura, y si lo alcanzas (solo con lo calificado). */
  function targetLine(s, ev) {
    const edit = function () { openTarget(s.id); };
    if (ev.target == null) {
      return el('div', { class: 'target-line' }, [el('span', { class: 'small muted', text: '¿Quieres más que un 5?' }),
        ui.button('Poner nota objetivo', { size: 'sm', kind: 'ghost', icon: 'target', onClick: edit })]);
    }
    let txt;
    if (ev.final != null) txt = ev.final >= ev.target - 1e-9 && ev.passed ? 'Objetivo conseguido' : 'Te quedaste a ' + fmt(ev.target - ev.final) + ' de tu objetivo';
    else if (ev.current != null) txt = 'Con un 10 en lo que queda llegarías a ' + fmt(ev.points + (100 - ev.gradedW) / 10) + (ev.points + (100 - ev.gradedW) / 10 < ev.target - 1e-9 ? ': ya no llegas.' : ' · mira la calculadora.');
    else txt = 'Aún no hay notas.';
    return el('div', { class: 'target-line' }, [
      ui.badge('Objetivo ' + fmt(ev.target), 'accent'),
      el('span', { class: 'small muted', text: txt }),
      ui.iconButton('edit', 'Cambiar la nota objetivo', edit, { size: 'sm' })
    ]);
  }

  function openTarget(sid) {
    const s = S.subject(sid);
    if (!s) return;
    const form = ui.form([
      { name: 'targetGrade', label: 'Nota que quieres sacar', type: 'number', min: 5, max: 10, step: 0.1, inputmode: 'decimal', autofocus: true,
        hint: 'Entre 5 y 10. La calculadora te dirá qué necesitas para llegar. Déjalo vacío para quitarlo.' }
    ], { targetGrade: s.targetGrade }, { onSubmit: function () { if (save()) m.close(true); } });
    function save() {
      if (!form.validate()) return false;
      S.saveSubject({ id: sid, targetGrade: form.get().targetGrade });
      return true;
    }
    const m = ui.modal({ title: 'Nota objetivo', subtitle: s.name, size: 'sm', body: form.node,
      actions: [{ spacer: true }, { label: 'Cancelar', kind: 'ghost' }, { label: 'Guardar', kind: 'primary', primary: true, onClick: save }] });
  }

  function summaryCard(s, ev) {
    const parts = [];
    if (!ev.valid) {
      parts.push(el('div', { class: 'note-box note-box--warning' }, [
        el('p', { text: 'Los bloques suman ' + pct(ev.weightSum) + '. Revisa la guía: hasta que sumen 100 % no hay nota final ni calculadora.' }),
        ui.button('Revisar el sistema', { size: 'sm', onClick: function () { openEditor(s.id); } })
      ]));
    }
    if (ev.final != null) {
      parts.push(el('div', { class: 'grade-big' }, [
        el('span', { class: 'grade-big__n', text: fmt(ev.final) }),
        ui.badge(ev.passed ? C.gradeLabel(ev.final) : 'Suspenso', ev.passed ? 'success' : 'danger')
      ]));
      parts.push(el('p', { class: 'muted', text: 'Nota final con todo calificado.' }));
    } else if (ev.current != null) {
      parts.push(el('div', { class: 'grade-big' }, [
        el('span', { class: 'grade-big__n', text: fmt(ev.current) }),
        el('span', { class: 'muted', text: 'de media en lo calificado' })
      ]));
      parts.push(meter(ev.gradedW / 100, pct(ev.gradedW) + ' de la nota calificado'));
      parts.push(el('p', { class: 'small muted', text: 'Calificado: ' + pct(ev.gradedW) + ' de la nota · Puntos asegurados: ' + fmt(ev.points) + ' de 10' }));
    } else {
      parts.push(el('p', { class: 'muted', text: 'Aún no hay notas. En cuanto califiques una evaluación (o pongas la nota de un bloque), verás aquí cómo vas.' }));
    }
    if (ev.fails.length) {
      parts.push(el('p', { class: 'note-box note-box--warning', text: 'No llegas al mínimo de ' + failText(ev.fails) + ': con eso no se aprueba, sea cual sea la media.' }));
    }
    parts.push(targetLine(s, ev));
    if (ev.notes) {
      parts.push(el('div', { class: 'note-box' }, [el('strong', { text: 'Reglas de la guía' }), el('p', { class: 'prewrap', text: ev.notes })]));
    }
    return ui.card({ title: 'Tu nota', icon: 'award', action: ui.button('Poner medias', { size: 'sm', kind: 'ghost', icon: 'edit', title: 'Medias de trabajos, asistencia y examen', onClick: function () { UOS.feature.averages.open(s.id); } }), body: el('div', { class: 'stack stack--tight' }, parts) });
  }

  function targetLabel(t, ev) {
    const base = { 5: 'Para aprobar (5)', 7: 'Para notable (7)', 9: 'Para sobresaliente (9)' }[t];
    if (ev && ev.target === t) return 'Tu objetivo (' + fmt(t) + ')' + (base ? ' · ' + base.replace(/^Para /, '').replace(/ \(\d\)$/, '') : '');
    return base || 'Para un ' + fmt(t);
  }

  function needText(n) {
    if (!n.possible) return 'imposible (haría falta un ' + fmt(n.need) + ')';
    if (n.need <= 0) return 'nada más: ya lo tienes';
    return 'un ' + fmt(n.need) + (n.atMin ? ' (el mínimo del bloque)' : '');
  }

  function calcCard(s, ev) {
    if (!ev.valid || !ev.pending.length) return null;
    const sim = sims[s.id] || (sims[s.id] = {});
    Object.keys(sim).forEach(function (k) { if (!ev.pending.some(function (c) { return c.id === k; })) delete sim[k]; });
    const out = el('div', { class: 'calc__out', 'aria-live': 'polite' });

    function paint() {
      U.clear(out);
      const r = C.simulate(ev, sim);
      if (!r) return;
      if (r.mode === 'need') {
        out.appendChild(el('p', null, [el('span', { text: 'En ' }), el('strong', { text: '«' + r.comp.name + '»' }), el('span', { text: ' necesitas:' })]));
        out.appendChild(el('dl', { class: 'needs' }, r.needs.map(function (n) {
          return [el('dt', { class: ev.target === n.target ? 'is-target' : null, text: targetLabel(n.target, ev) }),
            el('dd', { class: (n.possible ? '' : 'is-off') + (ev.target === n.target ? ' is-target' : ''), text: needText(n) })];
        })));
      } else if (r.mode === 'final') {
        out.appendChild(el('p', null, [el('span', { text: 'Con esas notas sacarías un ' }), el('strong', { text: fmt(r.final) }),
          el('span', { text: ' · ' + (r.passed ? C.gradeLabel(r.final) : 'Suspenso') })]));
      } else {
        out.appendChild(el('p', { class: 'muted', text: 'Deja en blanco solo el bloque que quieras despejar (ahora hay ' + r.blanks.length + ' en blanco), o rellénalos todos para ver la nota final.' }));
      }
      if (r.fails.length) out.appendChild(el('p', { class: 'note-box note-box--warning', text: 'Con lo supuesto no llegas al mínimo de ' + failText(r.fails) + ': no aprobarías.' }));
      clearBtn.hidden = !Object.keys(sim).length;
    }

    const rows = ev.pending.map(function (c) {
      const input = el('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '¿?', 'aria-label': 'Nota supuesta para ' + c.name });
      input.value = sim[c.id] == null ? '' : String(sim[c.id]).replace('.', ',');
      input.addEventListener('input', function () {
        const v = num(input.value);
        if (v != null && v >= 0 && v <= 10) sim[c.id] = v; else delete sim[c.id];
        input.classList.toggle('is-invalid', v != null && !(v >= 0 && v <= 10));
        paint();
      });
      const left = c.pendingW < c.weight - 1e-9 ? 'queda ' + pct(c.pendingW) + ' de ' + pct(c.weight) : pct(c.weight);
      return el('label', { class: 'calc__row' }, [
        el('span', { class: 'calc__label' }, [el('span', { text: c.name }),
          el('small', { text: left + (c.minGrade != null ? ' · mínimo ' + fmt(c.minGrade) : '') })]),
        input
      ]);
    });

    const clearBtn = ui.button('Borrar lo supuesto', { size: 'sm', kind: 'ghost', onClick: function () {
      Object.keys(sim).forEach(function (k) { delete sim[k]; });
      UOS.router.refresh();
    } });
    paint();

    return ui.card({
      title: 'Calculadora', icon: 'target', action: clearBtn,
      body: el('div', { class: 'calc' }, [
        el('p', { class: 'muted small', text: 'Supón una nota (sobre 10) para lo que te queda. Deja en blanco un bloque y te digo qué necesitas en él. Lo que supongas aquí no se guarda.' }),
        el('div', { class: 'calc__rows' }, rows),
        out
      ])
    });
  }

  /* ── Simulador de la extraordinaria ──────────────────────── */

  const extraKeep = {};     // por asignatura: bloques que te guardan (solo mientras la app está abierta)

  const extraNeed = C.extraNeed;

  function extraCard(s, ev) {
    if (ev.final == null || ev.passed) return null;
    if (!extraKeep[s.id]) {
      extraKeep[s.id] = new Set(ev.comps.filter(function (c) {
        return c.grade != null && c.grade >= Math.max(5, c.minGrade || 0) - 1e-9;
      }).map(function (c) { return c.id; }));
    }
    const keep = extraKeep[s.id];
    const out = el('div', { class: 'calc__out', 'aria-live': 'polite' });
    function paint() {
      U.clear(out);
      const r5 = extraNeed(ev, keep, 5);
      if (r5.none) {
        out.appendChild(el('p', { text: 'Si te guardan todos los bloques, la nota sería ' + fmt(r5.final) + ': no queda nada que repetir.' }));
        return;
      }
      out.appendChild(el('p', null, [el('span', { text: 'Repites: ' }), el('strong', { text: r5.redo.map(function (c) { return '«' + c.name + '»'; }).join(', ') }),
        el('span', { text: ' (' + pct(r5.redo.reduce(function (n, c) { return n + c.weight; }, 0)) + ' de la nota).' })]));
      const targets = [5, 7, 9];
      if (ev.target != null && targets.indexOf(ev.target) < 0) targets.push(ev.target);
      targets.sort(function (a, b) { return a - b; });
      out.appendChild(el('dl', { class: 'needs' }, targets.map(function (t) {
        const r = extraNeed(ev, keep, t);
        return [el('dt', { class: ev.target === t ? 'is-target' : null, text: targetLabel(t, ev) }),
          el('dd', { class: r.possible ? null : 'is-off', text: needText({ need: r.need, possible: r.possible, atMin: r.atMin }) })];
      })));
      if (r5.broken.length) out.appendChild(el('p', { class: 'note-box note-box--warning', text: 'Te guardas ' + failText(r5.broken) + ' sin llegar a su mínimo: así no se aprueba. Desmárcalo si lo repites.' }));
      if (r5.redo.length > 1) out.appendChild(el('p', { class: 'small muted', text: 'Supone la misma nota en todo lo que repites.' }));
    }
    const rows = ev.comps.map(function (c) {
      const cb = el('input', { type: 'checkbox', checked: keep.has(c.id), disabled: c.grade == null, 'data-focus-key': 'xk-' + c.id });
      cb.addEventListener('change', function () { if (cb.checked) keep.add(c.id); else keep.delete(c.id); paint(); });
      return el('label', { class: 'check' }, [cb, el('span', { class: 'check__box' }, I.get('check', 12)),
        el('span', { class: 'check__label' }, [el('span', { text: c.name }),
          el('small', { class: 'muted', text: ' · ' + pct(c.weight) + ' · ' + (c.grade != null ? 'tienes ' + fmt(c.grade) : 'sin nota') + (c.minGrade != null ? ' · mínimo ' + fmt(c.minGrade) : '') })])]);
    });
    paint();
    return ui.card({
      title: 'Para la extraordinaria', icon: 'target',
      body: el('div', { class: 'calc' }, [
        el('p', { class: 'muted small', text: 'Marca los bloques que te guardan para la extraordinaria (lo dice la guía docente) y te digo qué necesitas en el resto. No se guarda nada.' }),
        el('div', { class: 'stack stack--tight' }, rows),
        out
      ])
    });
  }

  function schemeCard(s, ev) {
    const rows = ev.comps.map(function (c) {
      const meta = [pct(c.weight)];
      if (c.minGrade != null) meta.push('mínimo ' + fmt(c.minGrade));
      const own = s.evaluation.find(function (x) { return x.id === c.id; });
      if (c.direct && own && own.log.length) meta.push('antes ' + own.log.slice(-3).map(function (h) { return fmt(h.g); }).join(' → '));
      if (!c.direct) meta.push(c.graded + ' de ' + c.linked.length + ' calificadas' + (c.ownWeights ? ' · con sus pesos' : ''));
      else if (c.kept) meta.push('guardada de otro curso');
      else if (c.fixed) meta.push('media puesta a mano');
      else meta.push('sin evaluaciones en la app');
      if (c.fixed && c.linked.length) meta.push('no cuentan sus ' + U.plural(c.linked.length, 'evaluación', 'evaluaciones'));
      const low = c.grade != null && (c.grade < 5 || (c.minGrade != null && c.grade < c.minGrade));
      const side = c.direct
        ? ui.button(c.directGrade != null ? fmt(c.directGrade) : 'Poner nota', { size: 'sm', kind: c.directGrade != null ? 'ghost' : 'secondary',
          title: 'Nota de este bloque', onClick: function () { openDirect(s.id, c.id); } })
        : el('span', { class: 'evrow__grade' + (low ? ' is-low' : ''), text: c.grade != null ? fmt(c.grade) : '—',
          title: c.grade != null ? 'Media de lo calificado en este bloque' : 'Sin notas todavía' });
      return el('div', { class: 'evrow' }, [
        el('div', { class: 'evrow__main' }, [el('span', { class: 'evrow__name', text: c.name }), el('span', { class: 'evrow__meta', text: meta.join(' · ') })]),
        side
      ]);
    });
    const foot = [];
    if (ev.loose.length) {
      foot.push(el('div', { class: 'note-box' }, [
        el('span', { text: U.plural(ev.loose.length, 'evaluación sin bloque no cuenta', 'evaluaciones sin bloque no cuentan') + ' en la nota. Ábrelas y elige su bloque. ' }),
        ui.link(UOS.router.subjectHref(s.id, 'evaluaciones'), 'Ver evaluaciones')
      ]));
    }
    foot.push(el('p', { class: 'small muted', text: 'Suman ' + pct(ev.weightSum) + '. Dentro de un bloque, sus evaluaciones cuentan lo mismo, salvo que todas tengan su propio peso: entonces el del bloque se reparte en esa proporción.' }));
    return ui.card({
      title: 'Reparto de la nota', icon: 'list', flush: true,
      action: ui.button('Editar', { size: 'sm', kind: 'ghost', icon: 'edit', onClick: function () { openEditor(s.id); } }),
      body: el('div', null, [el('div', { class: 'evrows' }, rows), el('div', { class: 'evfoot' }, foot)])
    });
  }

  function renderTab(s) {
    const ev = C.evaluation(s.id);
    const evo = UOS.feature.performance.gradeCard(s);
    if (!ev) {
      const g = C.grades(s.id);
      return el('div', { class: 'stack' }, [el('div', { class: 'card' }, ui.empty({
        icon: 'award', title: 'Sin sistema de evaluación',
        text: 'Pon la media de trabajos, asistencia y examen con lo que pesa cada una, o copia de la guía docente el reparto completo. Verás la nota que llevas y qué te hace falta en el examen.' +
          (g ? ' Mientras tanto, la media de tus ' + U.plural(g.count, 'nota', 'notas') + ' es ' + fmt(g.avg) + '.' : ''),
        actions: [ui.button('Poner medias', { kind: 'primary', icon: 'edit', onClick: function () { UOS.feature.averages.open(s.id); } }),
          ui.button('Copiar de la guía docente', { icon: 'list', onClick: function () { openEditor(s.id); } })]
      })), UOS.feature.course.attemptsCard(s), evo]);
    }
    return el('div', { class: 'overview' }, [
      el('div', { class: 'overview__main' }, [summaryCard(s, ev), extraCard(s, ev), evo, calcCard(s, ev)]),
      el('div', { class: 'overview__side' }, [schemeCard(s, ev), UOS.feature.course.attemptsCard(s)])
    ]);
  }

  /** Una línea para el inicio y el resumen: «7,2 · 40 % calificado» y, si se puede, lo que necesitas. */
  function summary(sid) {
    const r = C.gradeSummary(sid);
    if (!r) return null;
    if (r.mode === 'simple') {
      return { value: r.g.avg, detail: (r.g.weighted ? 'Media ponderada · ' : 'Media · ') + U.plural(r.g.count, 'nota', 'notas') +
        (r.g.weightCovered != null ? ' · ' + pct(r.g.weightCovered) + ' del peso' : ''), need: '' };
    }
    const ev = r.ev;
    if (ev.final != null) return { value: ev.final, detail: 'Nota final · ' + (ev.passed ? C.gradeLabel(ev.final) : 'Suspenso'), need: '' };
    if (ev.current == null) return null;
    let need = '';
    if (r.need) {
      need = !r.need.possible ? 'Aprobar ya no es posible con «' + r.need.comp.name + '»'
        : r.need.value <= 0 ? 'Ya tienes el aprobado'
        : 'Necesitas un ' + fmt(r.need.value) + ' en «' + r.need.comp.name + '» para aprobar';
    }
    if (r.toTarget && r.toTarget.possible && r.toTarget.value > 0) need += (need ? ' · ' : '') + 'un ' + fmt(r.toTarget.value) + ' para tu objetivo (' + fmt(ev.target) + ')';
    return { value: ev.current, detail: 'Llevas esto · ' + pct(ev.gradedW) + ' de la nota calificado', need: need };
  }

  /** En el inicio: partes con nota por debajo del mínimo de la guía. null si no hay ninguna. */
  function minsCard() {
    const list = C.belowMin();
    if (!list.length) return null;
    return ui.card({
      title: 'Por debajo del mínimo', icon: 'alert', meta: String(list.length), flush: true,
      body: el('div', { class: 'rows' }, list.map(function (x) {
        return el('a', { class: 'sjrow sjrow--wide', href: UOS.router.subjectHref(x.subject.id, 'notas') }, [
          el('span', { class: 'sjrow__name' }, [ui.dot(U.colorHex(x.subject.color)), el('span', { text: x.subject.name })]),
          el('span', { class: 'sjrow__meta' }, [
            el('strong', { text: x.comp.name + ': ' + fmt(x.comp.grade) + ' de ' + fmt(x.comp.minGrade) }),
            el('span', { class: x.possible ? null : 'is-low', text: x.closed ? ' · Esta parte ya está calificada: así no se aprueba' : x.possible ? ' · Necesitas un ' + fmt(x.need) + ' en lo que queda' : ' · Ya no llegas ni con un 10' })])
        ]);
      }))
    });
  }

  UOS.feature.grades = { minsCard, renderTab, openEditor, openDirect, parseGuide, summary, extraNeed };
})();
