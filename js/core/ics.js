/* University OS — exportar al calendario (.ics, RFC 5545).
   Hora "flotante" (la local de quien lo abre, sin zona): las clases y los
   exámenes son a las 10:00 allí donde estés. Una evaluación con hora no lleva
   hora de fin: la app no sabe cuánto dura y no se la inventa. */
UOS.ics = (function () {
  'use strict';

  const U = UOS.utils;

  /** Texto escapado para un valor .ics. */
  function esc(t) {
    return String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }

  /** Corta las líneas a 75 octetos (UTF-8) sin partir un carácter. */
  function fold(line) {
    const enc = new TextEncoder();
    if (enc.encode(line).length <= 75) return line;
    const out = [];
    let cur = '', bytes = 0, limit = 75;
    for (const ch of line) {
      const n = enc.encode(ch).length;
      if (bytes + n > limit) { out.push(cur); cur = ''; bytes = 0; limit = 74; }   // las siguientes empiezan con un espacio
      cur += ch;
      bytes += n;
    }
    out.push(cur);
    return out.join('\r\n ');
  }

  const day = function (k) { return k.replace(/-/g, ''); };
  const dateTime = function (k, t) { return day(k) + 'T' + t.replace(':', '') + '00'; };
  function stamp(ms) {
    const d = new Date(ms);
    const p = function (n) { return String(n).padStart(2, '0'); };
    return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + 'T' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z';
  }

  /**
   * items: [{ uid, date, time, endTime, title, place, description, category }]
   * Devuelve el texto del calendario.
   */
  function build(items, name) {
    const now = stamp(Date.now());
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//University OS//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + esc(name || 'University OS')
    ];
    items.forEach(function (it) {
      if (!U.isKey(it.date)) return;
      lines.push('BEGIN:VEVENT', 'UID:' + esc(it.uid) + '@university-os', 'DTSTAMP:' + now);
      if (U.isTime(it.time)) {
        lines.push('DTSTART:' + dateTime(it.date, it.time));
        if (U.isTime(it.endTime) && it.endTime > it.time) lines.push('DTEND:' + dateTime(it.date, it.endTime));
      } else {
        lines.push('DTSTART;VALUE=DATE:' + day(it.date), 'DTEND;VALUE=DATE:' + day(U.addDays(it.date, 1)));
      }
      lines.push('SUMMARY:' + esc(it.title));
      if (it.place) lines.push('LOCATION:' + esc(it.place));
      if (it.description) lines.push('DESCRIPTION:' + esc(it.description));
      if (it.category) lines.push('CATEGORIES:' + esc(it.category));
      if (it.transparent) lines.push('TRANSP:TRANSPARENT');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  return { build, esc, fold };
})();
