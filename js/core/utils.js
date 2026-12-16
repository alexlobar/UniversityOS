/* University OS — utilidades puras: versión, fechas, formato, DOM y catálogos.
   No conoce el estado ni toca el almacenamiento. */
window.UOS = window.UOS || {};
UOS.views = UOS.views || {};

UOS.utils = (function () {
  'use strict';

  /* La versión va en tres sitios que deben coincidir: aquí, CACHE en sw.js y
     data-build en index.html. Cambiar CACHE es lo que obliga al móvil a
     descargar la versión nueva. */
  const VERSION = '1.2.0';
  const BUILD_DATE = '2026-12-16';
  const CACHE_PREFIX = 'university-os-v';
  // Solo el tema va en localStorage: hay que leerlo antes de pintar.
  const THEME_KEY = 'universityOS.theme';

  /* ── Identificadores ─────────────────────────────────────── */

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  /* ── Fechas (siempre en hora local; nunca toISOString) ──── */

  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  // De lunes a domingo, como en los calendarios españoles.
  const WEEK_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const WEEK_SHORT = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

  const pad = (n) => String(n).padStart(2, '0');

  function toKey(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function todayKey() { return toKey(new Date()); }

  /** Valida "AAAA-MM-DD" y descarta fechas imposibles como 2025-02-30. */
  function isKey(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }
  function fromKey(k) {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(k, n) {
    const d = fromKey(k);
    return toKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  }
  /** Días de a a b. Con UTC para que los cambios de hora no resten un día. */
  function daysBetween(a, b) {
    const [y1, m1, d1] = a.split('-').map(Number);
    const [y2, m2, d2] = b.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }
  /** Días desde hoy hasta k (negativo si ya pasó). */
  function daysFromToday(k) { return daysBetween(todayKey(), k); }

  function relDay(k) {
    const n = daysFromToday(k);
    if (n === 0) return 'Hoy';
    if (n === 1) return 'Mañana';
    if (n === -1) return 'Ayer';
    if (n > 1) return n < 60 ? 'en ' + n + ' días' : 'en ' + Math.round(n / 30) + ' meses';
    return -n < 60 ? 'hace ' + (-n) + ' días' : 'hace ' + Math.round(-n / 30) + ' meses';
  }

  /** "12 ene" (o "12 ene 2027" si no es este año). long: "lunes, 12 de enero". */
  function fmtDate(k, opts) {
    if (!isKey(k)) return '';
    const d = fromKey(k);
    if (opts && opts.long) {
      return WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' de ' + MONTHS[d.getMonth()] +
        (d.getFullYear() !== new Date().getFullYear() ? ' de ' + d.getFullYear() : '');
    }
    return d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()] +
      (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
  }

  /** Marca de tiempo → "hace 5 min", "ayer", "12 ene". */
  function relTime(ms) {
    if (!ms) return '';
    const diff = Date.now() - ms;
    if (diff < 60000) return 'hace un momento';
    if (diff < 3600000) return 'hace ' + Math.floor(diff / 60000) + ' min';
    const k = toKey(new Date(ms));
    const days = daysFromToday(k);
    if (days === 0) return 'hace ' + Math.floor(diff / 3600000) + ' h';
    if (days === -1) return 'ayer';
    return fmtDate(k);
  }
  function fmtStamp(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return fmtDate(toKey(d)) + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /** Lunes de la semana de k (las semanas van de lunes a domingo). */
  function weekStart(k) {
    const dow = (fromKey(k).getDay() + 6) % 7;      // lunes = 0
    return addDays(k, -dow);
  }

  /** "HH:MM" válida. */
  function isTime(t) { return typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t); }
  /** Marca de tiempo → "HH:MM" local. */
  function timeOf(ms) { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  /** Minutos → "45 min", "1 h 5 min", "2 h". */
  function fmtMinutes(min) {
    const m = Math.round(min || 0);
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), r = m % 60;
    return h + ' h' + (r ? ' ' + r + ' min' : '');
  }
  /** Minutos → horas con un decimal: "3,5 h". */
  function fmtHours(min) { return fmtNum((min || 0) / 60, 1) + ' h'; }
  /** Milisegundos → reloj "25:13" o "1:05:09". */
  function fmtClock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    return (h ? h + ':' + pad(m) : String(m)) + ':' + pad(sec);
  }

  function greeting() {
    const h = new Date().getHours();
    if (h >= 6 && h < 14) return 'Buenos días';
    if (h >= 14 && h < 21) return 'Buenas tardes';
    return 'Buenas noches';
  }

  /* ── Formato ─────────────────────────────────────────────── */

  function fmtNum(n, dec) {
    return Number(n).toLocaleString('es-ES', { maximumFractionDigits: dec == null ? 1 : dec });
  }
  function fmtBytes(b) {
    if (!b) return '0 KB';
    if (b < 1024 * 1024) return fmtNum(Math.max(1, b / 1024), 0) + ' KB';
    if (b < 1024 * 1024 * 1024) return fmtNum(b / 1048576, 1) + ' MB';
    return fmtNum(b / 1073741824, 2) + ' GB';
  }
  function plural(n, one, many) { return fmtNum(n, 0) + ' ' + (n === 1 ? one : many); }
  function pct(x) { return Math.round(x * 100) + ' %'; }

  /** Minúsculas y sin tildes, para buscar. */
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  /* ── DOM ─────────────────────────────────────────────────── */

  const BOOL_PROPS = ['hidden', 'disabled', 'checked', 'selected', 'required', 'readOnly', 'multiple', 'autofocus'];

  /**
   * Crea un nodo. Los textos van siempre por textContent (nunca innerHTML):
   * así un nombre de archivo o un apunte no pueden inyectar HTML.
   * attrs: class, text, on:{evento:fn}, style:{prop|--var: valor}, data-*, aria-*,
   * booleanos como propiedad y el resto como atributo.
   */
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false && !BOOL_PROPS.includes(k)) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'on') for (const ev in v) node.addEventListener(ev, v[ev]);
        else if (k === 'style') for (const p in v) node.style.setProperty(p, v[p]);
        else if (k === 'value') node.value = v;
        else if (BOOL_PROPS.includes(k)) node[k] = !!v;
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    if (children != null) append(node, children);
    return node;
  }
  function append(node, children) {
    (Array.isArray(children) ? children : [children]).forEach(function (c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) append(node, c);
      else node.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    });
    return node;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); return node; }

  function debounce(fn, ms) {
    let t = null, lastArgs = null;
    function run() { t = null; const a = lastArgs; lastArgs = null; fn.apply(null, a); }
    function d() { lastArgs = arguments; clearTimeout(t); t = setTimeout(run, ms); }
    d.flush = function () { if (t) { clearTimeout(t); run(); } };
    d.cancel = function () { clearTimeout(t); t = null; lastArgs = null; };
    d.pending = function () { return !!t; };
    return d;
  }

  /* ── Catálogos ───────────────────────────────────────────── */
  // Viven aquí (no solo en el HTML) para que formularios y saneado no discrepen.

  const SUBJECT_COLORS = [
    { id: 'indigo', name: 'Índigo', hex: '#6366f1' },
    { id: 'blue', name: 'Azul', hex: '#3b82f6' },
    { id: 'cyan', name: 'Cian', hex: '#06b6d4' },
    { id: 'teal', name: 'Verde azulado', hex: '#14b8a6' },
    { id: 'green', name: 'Verde', hex: '#22c55e' },
    { id: 'lime', name: 'Lima', hex: '#84cc16' },
    { id: 'amber', name: 'Ámbar', hex: '#f59e0b' },
    { id: 'orange', name: 'Naranja', hex: '#f97316' },
    { id: 'red', name: 'Rojo', hex: '#ef4444' },
    { id: 'pink', name: 'Rosa', hex: '#ec4899' },
    { id: 'violet', name: 'Violeta', hex: '#a855f7' },
    { id: 'slate', name: 'Gris', hex: '#64748b' }
  ];

  const SEMESTERS = [
    { id: '', name: 'Sin indicar' },
    { id: '1C', name: '1.er cuatrimestre' },
    { id: '2C', name: '2.º cuatrimestre' },
    { id: 'anual', name: 'Anual' }
  ];

  // El estado de un tema lo declara el usuario: la app nunca lo deduce.
  const UNIT_STATUS = [
    { id: 'pending', name: 'Sin empezar' },
    { id: 'studying', name: 'En curso' },
    { id: 'studied', name: 'Estudiado' },
    { id: 'reviewed', name: 'Repasado' }
  ];

  const ASSESSMENT_TYPES = [
    { id: 'exam', name: 'Examen', group: 'exam' },
    { id: 'partial', name: 'Parcial', group: 'exam' },
    { id: 'assignment', name: 'Trabajo o entrega', group: 'task' },
    { id: 'lab', name: 'Práctica', group: 'task' },
    { id: 'presentation', name: 'Presentación', group: 'task' },
    { id: 'other', name: 'Otro', group: 'task' }
  ];

  const DOC_CATEGORIES = [
    { id: 'teoria', name: 'Teoría' },
    { id: 'apuntes', name: 'Apuntes' },
    { id: 'ejercicios', name: 'Ejercicios' },
    { id: 'examenes', name: 'Exámenes anteriores' },
    { id: 'practicas', name: 'Prácticas' },
    { id: 'bibliografia', name: 'Bibliografía' },
    { id: 'otro', name: 'Otros' }
  ];

  const EVENT_KINDS = [
    { id: 'class', name: 'Clase' },
    { id: 'tutoring', name: 'Tutoría' },
    { id: 'holiday', name: 'Día no lectivo' },
    { id: 'other', name: 'Otro' }
  ];

  function byId(list, id) { return list.find(function (x) { return x.id === id; }) || null; }
  function nameOf(list, id) { const x = byId(list, id); return x ? x.name : ''; }
  function colorHex(id) { return (byId(SUBJECT_COLORS, id) || SUBJECT_COLORS[0]).hex; }

  function fileExt(name) {
    const m = /\.([a-z0-9]{1,8})$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }

  /** Tipo visual de un archivo, por extensión y MIME. */
  function fileKind(name, mime) {
    const ext = fileExt(name);
    mime = mime || '';
    if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
    if (['ppt', 'pptx', 'odp', 'key'].includes(ext)) return 'slides';
    if (['doc', 'docx', 'odt', 'rtf', 'pages'].includes(ext)) return 'doc';
    if (['xls', 'xlsx', 'ods', 'csv', 'numbers'].includes(ext)) return 'sheet';
    if (mime.indexOf('image/') === 0 || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic'].includes(ext)) return 'image';
    if (mime.indexOf('video/') === 0 || ['mp4', 'webm', 'mov'].includes(ext)) return 'video';
    if (mime.indexOf('audio/') === 0 || ['mp3', 'm4a', 'wav', 'ogg'].includes(ext)) return 'audio';
    if (mime.indexOf('text/') === 0 || ['txt', 'md', 'tex', 'json', 'py', 'java', 'c', 'cpp', 'js', 'm', 'r', 'sql'].includes(ext)) return 'text';
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'archive';
    return 'other';
  }

  const KIND_LABEL = { pdf: 'PDF', slides: 'Presentación', doc: 'Documento', sheet: 'Hoja de cálculo',
    image: 'Imagen', video: 'Vídeo', audio: 'Audio', text: 'Texto', archive: 'Comprimido', other: 'Archivo' };

  /** Categoría probable por el nombre del archivo. Solo es una sugerencia: se puede cambiar. */
  function guessCategory(name) {
    const n = norm(name);
    if (/examen|exam|parcial|final|convocatoria/.test(n)) return 'examenes';
    if (/ejercicio|problema|boletin|hoja|relacion|solucion|actividad/.test(n)) return 'ejercicios';
    if (/practica|lab|laboratorio|guion/.test(n)) return 'practicas';
    if (/apunte|resumen|notas/.test(n)) return 'apuntes';
    if (/libro|bibliograf|articulo|paper/.test(n)) return 'bibliografia';
    if (/tema|unidad|leccion|capitulo|teoria|transparencia|diapositiva/.test(n)) return 'teoria';
    const kind = fileKind(name, '');
    if (kind === 'slides') return 'teoria';
    return 'otro';
  }

  return {
    VERSION, BUILD_DATE, CACHE_PREFIX, THEME_KEY,
    uid,
    MONTHS, MONTHS_SHORT, WEEKDAYS, WEEK_LETTERS, WEEK_SHORT,
    toKey, todayKey, isKey, fromKey, addDays, daysBetween, daysFromToday, relDay, fmtDate, relTime, fmtStamp, greeting,
    weekStart, isTime, timeOf, fmtMinutes, fmtHours, fmtClock,
    fmtNum, fmtBytes, plural, pct, norm,
    el, append, clear, debounce,
    SUBJECT_COLORS, SEMESTERS, UNIT_STATUS, ASSESSMENT_TYPES, DOC_CATEGORIES, EVENT_KINDS, KIND_LABEL,
    byId, nameOf, colorHex, fileExt, fileKind, guessCategory
  };
})();
