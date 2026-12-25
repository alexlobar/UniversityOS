/* University OS — utilidades puras: versión, fechas, formato, DOM y catálogos.
   No conoce el estado ni toca el almacenamiento. */
window.UOS = window.UOS || {};
UOS.views = UOS.views || {};

UOS.utils = (function () {
  'use strict';

  /* La versión va en tres sitios que deben coincidir: aquí, CACHE en sw.js y
     data-build en index.html. Cambiar CACHE es lo que obliga al móvil a
     descargar la versión nueva. */
  const VERSION = '1.18.0';
  const BUILD_DATE = '2026-12-25';   // la misma que la de su entrada en changelog.js
  const CACHE_PREFIX = 'university-os-v';
  // Solo el tema y el aspecto van en localStorage: hay que leerlos antes de pintar.
  const THEME_KEY = 'universityOS.theme';
  const LOOK_KEY = 'universityOS.look';     // color, letra y densidad: boot-theme.js los pone antes de pintar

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

  /** Como norm, pero letra a letra: mide lo mismo que el original, así una
      posición encontrada en el resultado sirve para cortar el texto original. */
  function fold(s) {
    return String(s || '').replace(/[^\u0000-@[-\u007f]/g, function (c) {
      const n = c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      return n.length === 1 ? n : c;
    });
  }

  /** Texto con las palabras buscadas marcadas (<mark>), como nodos: nunca HTML. */
  function markText(text, words, max) {
    const f = fold(text), out = [];
    const ws = (words || []).filter(Boolean);
    let pos = 0, marks = 0;
    while (ws.length && marks < (max || 300)) {
      let at = -1, len = 0;
      ws.forEach(function (w) { const i = f.indexOf(w, pos); if (i > -1 && (at < 0 || i < at || (i === at && w.length > len))) { at = i; len = w.length; } });
      if (at < 0) break;
      if (at > pos) out.push(document.createTextNode(text.slice(pos, at)));
      out.push(el('mark', { text: text.slice(at, at + len) }));
      pos = at + len;
      marks++;
    }
    if (pos < text.length) out.push(document.createTextNode(text.slice(pos)));
    return out;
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

  // Curso de la carrera al que pertenece una asignatura (1.º, 2.º…).
  const LEVELS = [
    { id: '', name: 'Sin indicar' },
    { id: '1', name: '1.º curso' }, { id: '2', name: '2.º curso' }, { id: '3', name: '3.º curso' },
    { id: '4', name: '4.º curso' }, { id: '5', name: '5.º curso' }, { id: '6', name: '6.º curso' }
  ];
  /* Las tres partes de la nota que se pueden poner con su media. El tipo de un bloque de la
     guía sale de su nombre: «Prácticas» son trabajos; «Parcial 1», examen. */
  const GRADE_KINDS = [
    { id: 'work', name: 'Trabajos y entregas', short: 'Trabajos' },
    { id: 'attendance', name: 'Asistencia a clase', short: 'Asistencia' },
    { id: 'exam', name: 'Examen', short: 'Examen' }
  ];
  function gradeKind(name) {
    const t = norm(name);
    if (/asist/.test(t)) return 'attendance';
    if (/exam|parcial|prueba|\btest/.test(t)) return 'exam';
    if (/trabaj|entreg|practic|proyecto|informe|memoria|ejercicio|tarea|laborator|portafolio|seminario/.test(t)) return 'work';
    return '';
  }
  // Al repetir: qué sirve del material del curso pasado.
  const REUSE = [
    { id: 'ok', name: 'Me vale', tone: 'success' },
    { id: 'check', name: 'Revisar', tone: 'warning' },
    { id: 'old', name: 'Ya no vale', tone: 'neutral' }
  ];
  // Pantallas con filtro de periodo y curso (cuando cada una lleva el suyo).
  const SCOPE_SCREENS = ['dashboard', 'subjects', 'assessments', 'calendar', 'transcript'];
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
  // Autoevaluación: la pone el usuario. La app no la calcula ni la deduce de nada.
  const CONF_LEVELS = [
    { id: 1, name: 'No lo entiendo' },
    { id: 2, name: 'Con muchas dudas' },
    { id: 3, name: 'Más o menos' },
    { id: 4, name: 'Bien' },
    { id: 5, name: 'Muy seguro' }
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

  // Expediente: carácter de la asignatura y convocatoria en la que se aprobó.
  const RECORD_TYPES = [
    { id: '', name: 'Sin indicar' },
    { id: 'basic', name: 'Formación básica' },
    { id: 'mandatory', name: 'Obligatoria' },
    { id: 'optional', name: 'Optativa' },
    { id: 'internship', name: 'Prácticas externas' },
    { id: 'thesis', name: 'Trabajo de fin de grado' },
    { id: 'other', name: 'Otra' }
  ];
  // Etiquetas de los temas (las pone el usuario).
  const UNIT_TAGS = [
    { id: 'sure', name: 'Entra seguro', tone: 'accent' },
    { id: 'hard', name: 'Difícil', tone: 'danger' },
    { id: 'review', name: 'Repasar', tone: 'warning' }
  ];
  const CALLS = [
    { id: '', name: 'Sin indicar' },
    { id: 'ord', name: 'Ordinaria' },
    { id: 'extra', name: 'Extraordinaria' }
  ];

  /* Aspecto (Ajustes → Apariencia). Los colores de verdad están en tokens.css
     (claro y oscuro); hex es solo para la muestra. */
  const ACCENTS = [
    { id: 'indigo', name: 'Índigo', hex: '#5b5fd9' },
    { id: 'blue', name: 'Azul', hex: '#2563eb' },
    { id: 'teal', name: 'Turquesa', hex: '#0f766e' },
    { id: 'green', name: 'Verde', hex: '#15803d' },
    { id: 'orange', name: 'Naranja', hex: '#c2410c' },
    { id: 'pink', name: 'Rosa', hex: '#be185d' },
    { id: 'violet', name: 'Violeta', hex: '#7c3aed' },
    { id: 'graphite', name: 'Grafito', hex: '#3f3f46' }
  ];
  const TEXT_SIZES = [
    { id: 'small', name: 'Pequeña' }, { id: 'normal', name: 'Normal' }, { id: 'large', name: 'Grande' }, { id: 'xlarge', name: 'Muy grande' }
  ];
  const DENSITIES = [{ id: 'comfy', name: 'Cómoda' }, { id: 'compact', name: 'Compacta' }];

  /** Lo que puede ir en la barra inferior del móvil (Ajustes va siempre al final). */
  const NAV_ITEMS = [
    { id: 'dashboard', name: 'Inicio', icon: 'home', href: '#/' },
    { id: 'subjects', name: 'Asignaturas', icon: 'book', href: '#/asignaturas' },
    { id: 'calendar', name: 'Calendario', icon: 'calendar', href: '#/calendario' },
    { id: 'assessments', name: 'Evaluaciones', icon: 'exam', href: '#/evaluaciones' },
    { id: 'plan', name: 'Plan', icon: 'target', href: '#/plan' },
    { id: 'performance', name: 'Rendimiento', icon: 'layers', href: '#/rendimiento' },
    { id: 'transcript', name: 'Expediente', icon: 'cap', href: '#/expediente' },
    { id: 'search', name: 'Buscar', icon: 'search', href: null }
  ];
  const TABBAR_DEFAULT = ['dashboard', 'subjects', 'calendar', 'assessments'];

  /** Tarjetas del inicio, en su orden de siempre (col: columna en pantallas anchas). */
  const DASH_CARDS = [
    { id: 'stats', name: 'Cifras de arriba', col: 'top' },
    { id: 'backup', name: 'Aviso de copia de seguridad', col: 'main' },
    { id: 'nextExam', name: 'Próximo examen', col: 'main' },
    { id: 'today', name: 'Para hoy', col: 'main' },
    { id: 'queue', name: 'Qué estudiar ahora', col: 'side' },
    { id: 'upcoming', name: 'Próximas fechas', col: 'main' },
    { id: 'week', name: 'Estudio esta semana', col: 'main' },
    { id: 'progress', name: 'Progreso por asignatura', col: 'main' },
    { id: 'attendance', name: 'Asistencia', col: 'side' },
    { id: 'mins', name: 'Por debajo del mínimo', col: 'side' },
    { id: 'weak', name: 'Puntos débiles', col: 'side' },
    { id: 'goals', name: 'Objetivo semanal', col: 'side' },
    { id: 'grades', name: 'Calificaciones', col: 'side' }
  ];

  /** Curso académico «2024-25». Acepta 2024/25, 2024-2025 o 2024 - 25; si no lo es, ''. */
  function academicYear(v) {
    const m = /^\s*((?:19|20)\d{2})\s*[-/]\s*((?:19|20)?\d{2})\s*$/.exec(String(v == null ? '' : v));
    if (!m) return '';
    const a = Number(m[1]), b = m[2].slice(-2);
    return String((a + 1) % 100).padStart(2, '0') === b ? a + '-' + b : '';
  }
  /** El curso siguiente: 2026-27 → 2027-28 ('' si no es un curso). */
  function nextYear(v) {
    const y = academicYear(v);
    if (!y) return '';
    const a = Number(y.slice(0, 4)) + 1;
    return a + '-' + String((a + 1) % 100).padStart(2, '0');
  }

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
    fmtNum, fmtBytes, plural, pct, norm, fold, markText,
    el, append, clear, debounce,
    SUBJECT_COLORS, SEMESTERS, UNIT_STATUS, CONF_LEVELS, ASSESSMENT_TYPES, DOC_CATEGORIES, EVENT_KINDS, KIND_LABEL,
    RECORD_TYPES, CALLS, UNIT_TAGS, LEVELS, GRADE_KINDS, gradeKind, REUSE, SCOPE_SCREENS, academicYear, nextYear,
    ACCENTS, TEXT_SIZES, DENSITIES, NAV_ITEMS, TABBAR_DEFAULT, DASH_CARDS, LOOK_KEY,
    byId, nameOf, colorHex, fileExt, fileKind, guessCategory
  };
})();
