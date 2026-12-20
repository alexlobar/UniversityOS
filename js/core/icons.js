/* University OS — iconos SVG de línea propios (24×24, trazo redondeado).
   Se crean con createElementNS: nada de innerHTML. */
UOS.icons = (function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  const P = {
    home: ['M3.5 10.5 12 3.5l8.5 7', 'M5.5 9v11h13V9', 'M10 20v-5.5h4V20'],
    book: ['M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5z', 'M5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5'],
    calendar: ['M6 4.5h12a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z', 'M4 9.5h16', 'M8.5 2.5v4', 'M15.5 2.5v4'],
    exam: ['M6 4.5h12a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z', 'M4 9.5h16', 'M8.5 2.5v4', 'M15.5 2.5v4', 'm9 15 2 2 4-4'],
    sliders: ['M4 7h9', 'M17 7h3', 'M15 5v4', 'M4 17h3', 'M11 17h9', 'M9 15v4', 'M4 12h13', 'M20 12h0'],
    plus: ['M12 5v14', 'M5 12h14'],
    search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'],
    file: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'],
    fileText: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M9 13h6', 'M9 17h4'],
    slides: ['M3 4h18', 'M5 4v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4', 'M12 15v4', 'm8.5 21 3.5-2 3.5 2'],
    image: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M9 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z', 'm20 15-4.5-4.5L5 20'],
    sheet: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M4 9.5h16', 'M4 14.5h16', 'M10 4v16'],
    play: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'm10 9 5 3-5 3z'],
    music: ['M9 18V5l11-2v13', 'M6 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M17 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
    archiveBox: ['M3.5 4.5h17v4h-17z', 'M5.5 8.5V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V8.5', 'M10 12.5h4'],
    download: ['M12 4v11', 'm7 10 5 5 5-5', 'M5 20h14'],
    upload: ['M12 20V9', 'm7 14 5-5 5 5', 'M5 4h14'],
    trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'm6 7 1 13h10l1-13', 'M9 7V4h6v3'],
    edit: ['M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z', 'm13.5 6.5 4 4'],
    pen: ['M12 20h8', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
    more: ['M5.5 12h.01', 'M12 12h.01', 'M18.5 12h.01'],
    chevronRight: ['m9 6 6 6-6 6'],
    chevronLeft: ['m15 6-6 6 6 6'],
    chevronDown: ['m6 9 6 6 6-6'],
    chevronUp: ['m6 15 6-6 6 6'],
    chart: ['M3 3v18h18', 'M8 17v-5', 'M13 17V8', 'M18 17v-8'],
    tag: ['M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z', 'M7.5 7.5h.01'],
    read: ['M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z', 'M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z'],
    columns: ['M3 4h18v16H3z', 'M9 4v16', 'M15 4v16'],
    expand:['M15 3h6v6', 'M9 21H3v-6', 'm21 3-7 7', 'm3 21 7-7'],
    x: ['M6 6l12 12', 'M18 6 6 18'],
    check: ['m5 12.5 4.5 4.5L19 7'],
    sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2.5v2', 'M12 19.5v2', 'M4.6 4.6l1.4 1.4', 'M18 18l1.4 1.4', 'M2.5 12h2', 'M19.5 12h2', 'M4.6 19.4 6 18', 'M18 6l1.4-1.4'],
    moon: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'],
    monitor: ['M4 5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M9 20h6', 'M12 16v4'],
    clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'],
    alert: ['M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z', 'M12 9.5v4', 'M12 17h.01'],
    list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
    arrowUp: ['M12 19V5', 'm6 11 6-6 6 6'],
    arrowDown: ['M12 5v14', 'm6 13 6 6 6-6'],
    external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
    eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
    cap: ['M2 9.5 12 4.5l10 5-10 5z', 'M6 11.5V16c3 2.5 9 2.5 12 0v-4.5', 'M22 9.5V15'],
    pin: ['M9 3.5h6l-1 6.5 3 3H7l3-3z', 'M12 13v7.5'],
    folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
    mail: ['M4 5.5h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z', 'm3.5 7 8.5 6.5L20.5 7'],
    user: ['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M4.5 21a7.5 7.5 0 0 1 15 0'],
    shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'm9 12 2 2 4-4'],
    database: ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'],
    info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v5', 'M12 8h.01'],
    phone: ['M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5z', 'M11 18h2'],
    target: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z', 'M12 11.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1z'],
    flag: ['M5 21V4', 'M5 4h11l-2 4 2 4H5'],
    award: ['M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'm8.5 14-1.5 7 5-3 5 3-1.5-7'],
    refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4.5V11h-6.5'],
    layers: ['m12 3 9 5-9 5-9-5z', 'm3 13 9 5 9-5'],
    grip: ['M9 6h.01', 'M15 6h.01', 'M9 12h.01', 'M15 12h.01', 'M9 18h.01', 'M15 18h.01'],
    stopwatch: ['M12 7.5a6.75 6.75 0 1 0 0 13.5 6.75 6.75 0 0 0 0-13.5z', 'M12 11v3.5', 'M10 2.75h4', 'M12 2.75v4.75', 'm18.25 6.75 1.5-1.5'],
    playSolid: ['m8 5.5 10.5 6.5L8 18.5z'],
    pause: ['M9 5.5v13', 'M15 5.5v13'],
    stopSquare: ['M7 7h10v10H7z']
  };
  // Estos se pintan macizos, no de línea.
  const SOLID = { playSolid: true, stopSquare: true };

  /** Devuelve un <svg>. size en px (16 por defecto). */
  function get(name, size, cls) {
    const s = size || 16;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', s);
    svg.setAttribute('height', s);
    svg.setAttribute('fill', SOLID[name] ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', name === 'more' || name === 'grip' ? '3' : '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    (P[name] || P.file).forEach(function (d) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  /** Rellena los <span data-icon="…"> del HTML estático. */
  function hydrate(root) {
    (root || document).querySelectorAll('[data-icon]').forEach(function (span) {
      if (span.firstChild) return;
      span.appendChild(get(span.getAttribute('data-icon'), Number(span.getAttribute('data-size')) || 18));
    });
  }

  /** Icono del estado de un tema, al estilo Linear (vacío → medio → check → check con anillo). */
  function status(id, size) {
    const s = size || 16;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', s);
    svg.setAttribute('height', s);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'status-icon status-icon--' + id);
    const add = function (tag, attrs) {
      const n = document.createElementNS(NS, tag);
      for (const k in attrs) n.setAttribute(k, attrs[k]);
      svg.appendChild(n);
    };
    if (id === 'pending') {
      add('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 });
    } else if (id === 'studying') {
      add('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 });
      add('path', { d: 'M8 4.5a3.5 3.5 0 0 1 0 7z', fill: 'currentColor' });
    } else {
      if (id === 'reviewed') add('circle', { cx: 8, cy: 8, r: 7.25, fill: 'none', stroke: 'currentColor', 'stroke-width': 1, opacity: .45 });
      add('circle', { cx: 8, cy: 8, r: id === 'reviewed' ? 5.5 : 6.5, fill: 'currentColor' });
      // El color del check lo pone el CSS (.status-check), según el tema.
      add('path', { d: id === 'reviewed' ? 'm5.6 8.1 1.6 1.6 3.2-3.3' : 'm5.2 8.2 1.9 1.9 3.7-3.8', fill: 'none',
        stroke: '#fff', class: 'status-check', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    }
    return svg;
  }

  return { get, hydrate, status };
})();
