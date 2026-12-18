/* University OS — rendimiento: puntos débiles (solo con tu confianza, tus errores
   y tus repasos), autoevaluación por asignatura y evolución de las notas.
   Nada de porcentajes de dominio: cada tema dice por qué sale aquí. */
(function () {
  'use strict';

  const U = UOS.utils, I = UOS.icons, S = UOS.store, C = UOS.calc, ui = UOS.ui, el = U.el;
  UOS.feature = UOS.feature || {};

  const NS = 'http://www.w3.org/2000/svg';
  const fmt = function (n) { return U.fmtNum(n, 2); };
  const PASS = 5;

  /* ── Gráfico de evolución (escala 0–10) ───────────────────────
     Una sola serie: color de acento, sin leyenda. Puntos en orden y a la misma
     distancia (son pocas notas y lo que importa es la secuencia); la fecha va
     debajo. Línea del 5 de referencia, el último valor rotulado, detalle al
     pasar el ratón o con el teclado, y la misma información en tabla. */
  function lineChart(points, o) {
    o = o || {};
    const n = points.length;
    const xOf = function (i) { return n === 1 ? 50 : 7 + i * 86 / (n - 1); };       // % del ancho
    const yOf = function (v) { return Math.max(0, Math.min(10, v)) * 10; };          // % desde abajo
    const ticks = [0, 2.5, 5, 7.5, 10];
    const everyLabel = n <= 6 ? 1 : Math.ceil(n / 5);

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'lchart__svg');
    svg.setAttribute('aria-hidden', 'true');
    if (n > 1) {
      const line = document.createElementNS(NS, 'polyline');
      line.setAttribute('points', points.map(function (p, i) { return xOf(i) + ',' + (100 - yOf(p.value)); }).join(' '));
      line.setAttribute('class', 'lchart__line');
      svg.appendChild(line);
    }

    const tip = el('div', { class: 'wchart__tip', role: 'tooltip', hidden: true });
    const dots = points.map(function (p, i) {
      const b = el('button', {
        type: 'button', class: 'lchart__hit' + (p.value < PASS ? ' is-fail' : ''), style: { left: xOf(i) + '%', bottom: yOf(p.value) + '%' },
        'aria-label': p.label + ', ' + (p.date ? U.fmtDate(p.date) + ': ' : '') + fmt(p.value) + ' sobre 10',
        on: { pointerenter: function () { show(b, p); }, pointerleave: hide, focus: function () { show(b, p); }, blur: hide }
      }, el('span', { class: 'lchart__dot' }));
      return b;
    });
    const last = points[n - 1];
    const plot = el('div', { class: 'lchart__plot' }, [
      el('div', { class: 'wchart__grid', 'aria-hidden': 'true' }, ticks.map(function (t) {
        return el('span', { class: 'wchart__line' + (t === 0 ? ' is-base' : '') + (t === PASS ? ' lchart__pass' : ''), style: { bottom: t * 10 + '%' } });
      })),
      svg,
      el('span', { class: 'lchart__value', 'aria-hidden': 'true', text: fmt(last.value),
        style: { left: xOf(n - 1) + '%', bottom: yOf(last.value) + '%' } }),
      el('div', { class: 'lchart__dots' }, dots),
      tip
    ]);

    function show(b, p) {
      ui.swap(tip, el('div', { class: 'wchart__tip-head' }, [
        el('strong', { text: fmt(p.value) + ' sobre 10' + (p.extra ? ' · ' + p.extra : '') }),
        el('span', { text: p.label }),
        p.date ? el('span', { text: U.fmtDate(p.date, { long: true }) }) : null
      ]));
      tip.hidden = false;
      const pr = plot.getBoundingClientRect(), br = b.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      const x = Math.min(Math.max(br.left - pr.left + br.width / 2, half), pr.width - half);
      const top = br.top - pr.top - tip.offsetHeight - 4;
      tip.style.setProperty('left', x + 'px');
      tip.style.setProperty('top', (top < 0 ? br.bottom - pr.top + 4 : top) + 'px');
    }
    function hide() { tip.hidden = true; }

    const chart = el('div', { class: 'lchart' }, [
      el('div', { class: 'wchart__y', 'aria-hidden': 'true' }, ticks.map(function (t) {
        return el('span', { class: 'wchart__tick' + (t === PASS ? ' lchart__pass-tick' : ''), style: { bottom: t * 10 + '%' }, text: U.fmtNum(t, 1) });
      })),
      plot,
      el('span'),
      el('div', { class: 'lchart__x', 'aria-hidden': 'true' }, points.map(function (p, i) {
        const showIt = i === 0 || i === n - 1 || i % everyLabel === 0;
        return showIt ? el('span', { class: 'lchart__xl', style: { left: xOf(i) + '%' }, text: p.short }) : null;
      }))
    ]);

    const dated = points.some(function (p) { return p.date; });
    const table = el('table', { class: 'wtable', hidden: true }, [
      el('thead', null, el('tr', null, [el('th', { text: o.what || 'Evaluación' }), dated ? el('th', { text: 'Fecha' }) : null, el('th', { text: 'Nota (sobre 10)' })])),
      el('tbody', null, points.map(function (p) {
        return el('tr', null, [el('td', { text: p.label }), dated ? el('td', { text: p.date ? U.fmtDate(p.date) : '—' }) : null,
          el('td', { text: fmt(p.value) + (p.extra ? ' (' + p.extra + ')' : '') })]);
      }))
    ]);
    const toggle = el('button', { type: 'button', class: 'wchart__toggle', on: { click: function () {
      const showTable = table.hidden;
      table.hidden = !showTable;
      chart.hidden = showTable;
      toggle.textContent = showTable ? 'Ver gráfico' : 'Ver como tabla';
    } } }, 'Ver como tabla');
    return el('figure', { class: 'wfig', 'aria-label': o.aria || 'Evolución de las notas' }, [chart, table, toggle]);
  }

  /** Puntos de las notas de una asignatura. */
  function gradePoints(sid) {
    const g = C.gradeSeries(sid);
    return {
      undated: g.undated,
      points: g.points.map(function (p) {
        return { label: p.label, date: p.date, short: U.fmtDate(p.date), value: p.value, extra: p.max !== 10 ? U.fmtNum(p.raw, 2) + '/' + U.fmtNum(p.max, 2) : '' };
      })
    };
  }

  /** Tarjeta «Evolución de tus notas» de una asignatura. null si hay menos de 2 notas con fecha. */
  function gradeCard(s, o) {
    o = o || {};
    const g = gradePoints(s.id);
    if (g.points.length < 2) return null;
    return ui.card({
      title: o.title || 'Evolución de tus notas', icon: 'award',
      meta: o.title ? null : U.plural(g.points.length, 'nota', 'notas'),
      action: o.link ? ui.link(UOS.router.subjectHref(s.id, 'notas'), 'Notas', 'card__link') : null,
      body: el('div', null, [
        lineChart(g.points, { aria: 'Notas de ' + s.name + ' en orden de fecha, sobre 10' }),
        g.undated ? el('p', { class: 'muted small', text: U.plural(g.undated, 'nota sin fecha no sale', 'notas sin fecha no salen') + ' en el gráfico.' }) : null
      ])
    });
  }

  /* ── Puntos débiles ──────────────────────────────────────── */

  function weakRow(w) {
    const u = w.unit, s = w.subject;
    return el('div', { class: 'wrow' }, [
      el('button', { type: 'button', class: 'wrow__main', on: { click: function () { UOS.feature.topics.openSheet(u.id); } } }, [
        el('span', { class: 'wrow__title' }, [el('span', { text: u.title }), UOS.feature.topics.confChip(u)]),
        el('span', { class: 'wrow__why' }, [ui.dot(U.colorHex(s.color)), el('span', {
          text: s.name + (w.exam ? ' · entra en ' + w.exam.title + ' ' + U.relDay(w.exam.date).toLowerCase() : '')
        })]),
        el('span', { class: 'wrow__reasons' }, w.reasons.map(function (r) {
          return el('span', { class: 'reason reason--' + r.kind }, [I.get(r.kind === 'mistakes' ? 'alert' : r.kind === 'review' ? 'refresh' : 'target', 12), el('span', { text: r.text })]);
        }))
      ]),
      w.exam ? ui.iconButton('playSolid', 'Estudiar este tema ahora', function () { UOS.feature.study.start(u.subjectId, u.id); }, { size: 'sm' }) : null
    ]);
  }

  /** Para el inicio: los 3 primeros. null si no hay ninguno. */
  function weakCard() {
    const list = C.weaknesses();
    if (!list.length) return null;
    return ui.card({
      title: 'Puntos débiles', icon: 'alert', meta: String(list.length), flush: true,
      action: ui.link('#/rendimiento', 'Ver todos', 'card__link'),
      body: el('div', { class: 'rows' }, list.slice(0, 3).map(weakRow))
    });
  }

  /* ── Pantalla ────────────────────────────────────────────── */

  function levelsBar(c) {
    if (!c.rated) return el('span', { class: 'meter' });
    const none = c.units - c.rated;
    return el('span', { class: 'levels', role: 'img', 'aria-label': c.levels.map(function (n, i) { return n + ' con un ' + (i + 1); }).join(', ') + (none ? ', ' + none + ' sin autoevaluar' : '') },
      c.levels.map(function (n, i) { return n ? el('span', { class: 'levels__seg conf--' + (i + 1), style: { 'flex-grow': String(n) }, title: n + ' con un ' + (i + 1) }) : null; })
        .concat([none ? el('span', { class: 'levels__seg levels__seg--none', style: { 'flex-grow': String(none) }, title: none + ' sin autoevaluar' }) : null]));
  }

  function subjectsCard(list) {
    return ui.card({
      title: 'Por asignatura', icon: 'list', flush: true,
      body: el('div', { class: 'rows' }, list.map(function (c) {
        const s = c.subject;
        return el('a', { class: 'sjrow', href: UOS.router.subjectHref(s.id, 'temas') }, [
          el('span', { class: 'sjrow__name' }, [ui.dot(U.colorHex(s.color)), el('span', { text: s.name })]),
          levelsBar(c),
          el('span', { class: 'sjrow__meta', text: c.units
            ? c.rated + ' de ' + c.units + ' autoevaluados' + (c.open ? ' · ' + U.plural(c.open, 'error', 'errores') : '')
            : 'Sin temas' })
        ]);
      }))
    });
  }

  function weakList(list) {
    if (!list.length) {
      const anyData = S.subjects({ archived: false }).some(function (s) {
        return S.units(s.id).some(function (u) { return u.confidence || u.mistakes.length; });
      });
      return el('div', { class: 'card' }, ui.empty({
        icon: anyData ? 'check' : 'target',
        title: anyData ? 'Ningún punto débil con lo que has marcado' : 'Aún no hay datos para detectar puntos débiles',
        text: anyData
          ? 'Ningún tema tiene confianza baja, errores sin resolver ni repasos pendientes cerca de un examen.'
          : 'Abre un tema y di cómo lo llevas (de 1 a 5), o apunta lo que fallas en los ejercicios. Con eso, y solo con eso, la app te dirá qué flojea.'
      }));
    }
    const groups = [
      { title: 'Entran en un examen en los próximos 14 días', items: list.filter(function (w) { return w.days != null && w.days <= 14; }) },
      { title: 'Más adelante o sin examen', items: list.filter(function (w) { return w.days == null || w.days > 14; }) }
    ].filter(function (g) { return g.items.length; });
    return ui.card({
      title: 'Puntos débiles', icon: 'alert', meta: String(list.length), flush: true,
      body: el('div', { class: 'rows' }, groups.reduce(function (acc, g) {
        acc.push(el('p', { class: 'rows__label', text: g.title }));
        g.items.forEach(function (w) { acc.push(weakRow(w)); });
        return acc;
      }, []))
    });
  }

  UOS.views.performance = {
    nav: 'performance',
    title: function () { return 'Rendimiento'; },
    render: function () {
      const subjects = S.subjects({ archived: false });
      const head = ui.pageHead({
        title: 'Rendimiento',
        subtitle: 'Qué flojea según lo que tú marcas: tu confianza en cada tema, tus errores y tus repasos',
        actions: subjects.length ? [ui.button('Apuntar un error', { icon: 'plus', kind: 'primary', onClick: function () { UOS.feature.topics.openMistake(null); } })] : null
      });
      if (!subjects.length) {
        return el('div', { class: 'page' }, [head, el('div', { class: 'card' }, ui.empty({
          icon: 'book', title: 'Sin asignaturas activas', text: 'Crea tus asignaturas y su temario para ver aquí tu rendimiento.',
          actions: [ui.button('Nueva asignatura', { kind: 'primary', icon: 'plus', onClick: function () { UOS.feature.subjects.openForm(); } })]
        }))]);
      }
      const charts = subjects.map(function (s) { return gradeCard(s, { title: s.name, link: true }); }).filter(Boolean);
      const years = C.yearSeries();
      const how = ui.card({ title: 'Cómo se calcula', icon: 'info', body: el('div', { class: 'stack stack--tight small muted' }, [
        el('p', { text: 'Un tema sale como punto débil si te pusiste un 1 o un 2, si tiene errores sin resolver, o si toca repasarlo y entra en un examen en los próximos 14 días. Siempre se dice cuál de las tres.' }),
        el('p', { text: 'Primero los que entran antes en un examen; después, los que tienen más motivos.' }),
        el('p', { text: 'La confianza la pones tú en la ficha de cada tema: la app no la calcula ni la deduce del tiempo o de las notas.' }),
        el('p', { text: 'Las notas se pasan a base 10 y van en orden de fecha. La línea marca el 5.' })
      ]) });
      return el('div', { class: 'page' }, [head, el('div', { class: 'overview' }, [
        el('div', { class: 'overview__main' }, [
          weakList(C.weaknesses()),
          charts.length ? el('h2', { class: 'section-title', text: 'Evolución de tus notas' }) : null
        ].concat(charts.length ? charts : [ui.card({ title: 'Evolución de tus notas', icon: 'award',
          body: el('p', { class: 'muted', text: 'Cuando una asignatura tenga al menos 2 notas con fecha (en Evaluaciones), aquí verás cómo evolucionan.' }) })])),
        el('div', { class: 'overview__side' }, [
          subjectsCard(C.selfAssessment()),
          years.length >= 2 ? ui.card({ title: 'Media del expediente por curso', icon: 'cap', action: ui.link('#/expediente', 'Expediente', 'card__link'),
            body: lineChart(years.map(function (y) { return { label: y.label, short: y.short, value: y.value, extra: U.fmtNum(y.credits, 1) + ' ECTS' }; }),
              { what: 'Curso', aria: 'Media del expediente de cada curso, sobre 10' }) }) : null,
          how
        ])
      ])]);
    }
  };

  UOS.feature.performance = { lineChart, gradeCard, weakCard, weakRow };
})();
