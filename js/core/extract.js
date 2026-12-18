/* University OS — saca el texto de los documentos para poder buscar dentro.
   Word (.docx), PowerPoint (.pptx), Excel (.xlsx), OpenDocument (.odt/.odp/.ods)
   y archivos de texto. Los de Office y OpenDocument son .zip con XML dentro: se
   leen con UOS.zip y DOMParser, sin descargar nada y sin que nada salga del
   dispositivo. Los PDF no (el usuario decidió no añadir pdf.js): se buscan por nombre.
   Lo sacado se guarda en el almacén 'texts' (una caché: se puede rehacer). */
UOS.extract = (function () {
  'use strict';

  const U = UOS.utils;
  const VERSION = 1;                        // súbelo si cambia lo que se saca: se vuelve a leer todo
  const MAX_CHARS = 400000;                 // por documento
  const MAX_BYTES = 60 * 1024 * 1024;       // no se leen archivos más grandes
  const TEXT_EXT = ['txt', 'md', 'csv', 'tex', 'json', 'xml', 'html', 'htm', 'py', 'java', 'c', 'cpp', 'h', 'js', 'm', 'r', 'sql'];

  /** Qué lector le toca a un archivo, o null si no se puede leer. */
  function kindOf(name, mime) {
    const ext = U.fileExt(name);
    if (['docx', 'pptx', 'xlsx', 'odt', 'odp', 'ods'].indexOf(ext) > -1) return ext;
    if (TEXT_EXT.indexOf(ext) > -1 || /^text\//.test(mime || '')) return 'text';
    return null;
  }

  function xml(str) {
    const doc = new DOMParser().parseFromString(str, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('XML dañado');
    return doc;
  }

  /** Office Open XML: un salto por párrafo (p), el texto de t, tabuladores y saltos de línea. */
  function ooxmlText(doc) {
    const out = [];
    const all = doc.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const n = all[i].localName;
      if (n === 'p') out.push('\n');
      else if (n === 't') out.push(all[i].textContent);
      else if (n === 'tab') out.push('\t');
      else if (n === 'br' || n === 'cr') out.push('\n');
    }
    return out.join('');
  }

  /** OpenDocument: cada text:p / text:h de primer nivel, en orden. */
  function odfText(root) {
    const out = [];
    const all = root.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const e = all[i];
      if (e.nodeName !== 'text:p' && e.nodeName !== 'text:h') continue;
      let p = e.parentNode, nested = false;
      while (p && p !== root) { if (p.nodeName === 'text:p' || p.nodeName === 'text:h') { nested = true; break; } p = p.parentNode; }
      if (!nested) out.push(e.textContent);
    }
    return out.join('\n');
  }

  const tidy = function (s) { return s.replace(/\r/g, '').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim(); };

  async function entryText(entries, name) {
    const e = entries.find(function (x) { return x.name === name; });
    return e ? (await e.blob()).text() : null;
  }

  /** Junta partes (diapositivas, hojas…) en un solo texto y recuerda dónde empieza cada una. */
  function joinParts(list) {
    let text = '';
    const parts = [];
    list.forEach(function (p) {
      const t = tidy(p.text);
      if (!t) return;
      if (text) text += '\n\n';
      parts.push({ label: p.label, start: text.length });
      text += t;
    });
    return { text: text, parts: parts };
  }

  async function read(blob, name, mime) {
    const kind = kindOf(name, mime);
    if (!kind) return null;
    if (blob.size > MAX_BYTES) return { kind: kind, text: '', parts: [], error: 'Demasiado grande para leerlo (' + U.fmtBytes(blob.size) + ').' };
    let res;
    if (kind === 'text') {
      res = { text: tidy(await blob.text()), parts: [] };
    } else {
      const entries = await UOS.zip.read(blob);
      if (kind === 'docx') {
        const names = ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml'];
        const list = [];
        for (const n of names) { const s = await entryText(entries, n); if (s) list.push({ label: '', text: ooxmlText(xml(s)) }); }
        res = { text: tidy(list.map(function (x) { return x.text; }).join('\n\n')), parts: [] };
      } else if (kind === 'pptx') {
        const slides = entries.map(function (e) { const m = /^ppt\/slides\/slide(\d+)\.xml$/.exec(e.name); return m ? { n: Number(m[1]), e: e } : null; })
          .filter(Boolean).sort(function (a, b) { return a.n - b.n; });
        const list = [];
        for (const s of slides) list.push({ label: 'Diapositiva ' + s.n, text: ooxmlText(xml(await (await s.e.blob()).text())) });
        res = joinParts(list);
      } else if (kind === 'xlsx') {
        const s = await entryText(entries, 'xl/sharedStrings.xml');
        const doc = s ? xml(s) : null;
        const items = doc ? Array.prototype.map.call(doc.getElementsByTagName('si'), function (x) { return x.textContent; }) : [];
        res = { text: tidy(items.join('\n')), parts: [] };
      } else {
        const s = await entryText(entries, 'content.xml');
        if (!s) throw new Error('No es un documento OpenDocument.');
        const doc = xml(s);
        if (kind === 'odp') {
          const pages = doc.getElementsByTagName('draw:page');
          const list = [];
          for (let i = 0; i < pages.length; i++) list.push({ label: 'Diapositiva ' + (i + 1), text: odfText(pages[i]) });
          res = joinParts(list);
        } else {
          res = { text: tidy(odfText(doc.documentElement)), parts: [] };
        }
      }
    }
    if (res.text.length > MAX_CHARS) res.text = res.text.slice(0, MAX_CHARS);
    return { kind: kind, text: res.text, parts: res.parts.filter(function (p) { return p.start < res.text.length; }), error: '' };
  }

  /* ── Cola: lee los documentos que aún no tienen texto ─────── */

  const S = function () { return UOS.store; };
  let running = false, again = false, started = false;
  const pause = function () { return new Promise(function (r) { setTimeout(r, 30); }); };

  function pending() {
    return S().documents().filter(function (d) {
      if (!d.fileId || !S().hasFile(d.fileId) || !kindOf(d.name, d.mime)) return false;
      return !fresh(S().textOf(d.fileId), d);
    });
  }

  const fresh = function (t, d) { return !!t && t.v === VERSION && t.size === d.size; };

  /** El texto de un documento: el guardado si vale; si no, lo saca ahora y lo guarda. null si no se puede leer. */
  async function textFor(d, blob) {
    if (!d || !d.fileId || !kindOf(d.name, d.mime)) return null;
    await S().loadTexts();
    const t = S().textOf(d.fileId);
    if (fresh(t, d)) return t;
    const b = blob || await S().getFile(d.fileId);
    if (!b) return null;
    let r;
    try { r = await read(b, d.name, d.mime); } catch (err) { r = { kind: kindOf(d.name, d.mime), text: '', parts: [], error: 'No se ha podido leer: ' + (err && err.message ? err.message : 'formato no reconocido') }; }
    if (!r) return null;
    const rec = { id: d.fileId, docId: d.id, v: VERSION, kind: r.kind, text: r.text, parts: r.parts, error: r.error, size: d.size, at: Date.now() };
    await S().saveText(rec);
    return rec;
  }

  async function run() {
    if (running) { again = true; return; }
    running = true;
    try {
      await S().loadTexts();
      await S().pruneTexts();
      do {
        again = false;
        for (const d of pending()) {
          if (!S().document(d.id)) continue;            // borrado mientras tanto
          await textFor(d);
          await pause();
        }
      } while (again);
    } catch (err) {
      console.warn('No se ha podido indexar', err);
    } finally {
      running = false;
    }
  }

  /** Arranca: indexa lo que falte y vuelve a mirar cuando cambian los documentos. */
  function start() {
    if (started) return;
    started = true;
    const later = U.debounce(run, 1500);
    S().subscribe(function (type, d) { if (type === 'change' && ['documents', 'subjects', 'all'].indexOf(d.col) > -1) later(); });
    run();
  }

  /** Para Ajustes: cuántos documentos se pueden leer y cuántos ya tienen texto. */
  function status() {
    const docs = S().documents().filter(function (d) { return kindOf(d.name, d.mime); });
    const withFile = docs.filter(function (d) { return S().hasFile(d.fileId); });
    const done = withFile.filter(function (d) { const t = S().textOf(d.fileId); return t && t.v === VERSION && !t.error; });
    const failed = withFile.filter(function (d) { const t = S().textOf(d.fileId); return t && t.v === VERSION && t.error; });
    return { readable: docs.length, withFile: withFile.length, done: done.length, failed: failed.length, running: running };
  }

  return { VERSION, kindOf, read, textFor, run, start, status };
})();
