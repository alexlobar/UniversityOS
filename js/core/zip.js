/* University OS — ZIP mínimo para la copia completa.
   Escribe sin comprimir (los PDF y PowerPoint ya vienen comprimidos y así no
   hace falta ninguna librería). Lee ZIP sin comprimir o con deflate (por si el
   .zip se ha vuelto a comprimir con el explorador de archivos), usando
   DecompressionStream del navegador. Hasta 4 GB y 65 535 archivos (sin ZIP64). */
UOS.zip = (function () {
  'use strict';

  const LIMIT = 0xFFFFFFFF;

  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function dosTime(d) { return (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1); }
  function dosDate(d) { return ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(); }

  /**
   * entries: [{ name: 'carpeta/archivo.pdf', data: Blob | string }]. Devuelve un Blob .zip.
   * Los archivos se leen de uno en uno (para la suma de control) y no se copian:
   * el Blob final apunta a los originales.
   */
  async function build(entries, onProgress) {
    if (entries.length > 0xFFFF) throw new Error('Demasiados archivos para un .zip (más de 65 535).');
    const enc = new TextEncoder();
    const now = new Date(), t = dosTime(now), d = dosDate(now);
    const parts = [], central = [];
    let offset = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const blob = typeof e.data === 'string' ? new Blob([enc.encode(e.data)]) : e.data;
      const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
      const size = blob.size;
      const name = enc.encode(e.name);
      if (offset + 30 + name.length + size > LIMIT) throw new Error('La copia completa pasaría de 4 GB. Borra documentos que no necesites o guarda la copia sin documentos.');
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true);              // versión necesaria: 2.0
      h.setUint16(6, 0x0800, true);          // nombres en UTF-8
      h.setUint16(8, 0, true);               // sin comprimir
      h.setUint16(10, t, true);
      h.setUint16(12, d, true);
      h.setUint32(14, crc, true);
      h.setUint32(18, size, true);
      h.setUint32(22, size, true);
      h.setUint16(26, name.length, true);
      h.setUint16(28, 0, true);
      parts.push(h.buffer, name, blob);
      central.push({ name: name, crc: crc, size: size, offset: offset });
      offset += 30 + name.length + size;
      if (onProgress) onProgress(i + 1, entries.length);
    }
    const cdStart = offset;
    let cdSize = 0;
    central.forEach(function (c) {
      const h = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x02014b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 20, true);
      h.setUint16(8, 0x0800, true);
      h.setUint16(10, 0, true);
      h.setUint16(12, t, true);
      h.setUint16(14, d, true);
      h.setUint32(16, c.crc, true);
      h.setUint32(20, c.size, true);
      h.setUint32(24, c.size, true);
      h.setUint16(28, c.name.length, true);
      // extra, comentario, disco, atributos: 0
      h.setUint32(42, c.offset, true);
      parts.push(h.buffer, c.name);
      cdSize += 46 + c.name.length;
    });
    if (cdStart + cdSize > LIMIT) throw new Error('La copia completa pasaría de 4 GB.');
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, central.length, true);
    end.setUint16(10, central.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, cdStart, true);
    parts.push(end.buffer);
    return new Blob(parts, { type: 'application/zip' });
  }

  /**
   * Lee el índice de un .zip. Devuelve [{ name, size, blob() → Promise<Blob> }]
   * sin leer todavía el contenido de cada archivo.
   */
  async function read(file) {
    const bad = function () { return new Error('El archivo no es un .zip válido.'); };
    const tailLen = Math.min(file.size, 22 + 0xFFFF);
    if (tailLen < 22) throw bad();
    const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) { if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw bad();
    const count = tail.getUint16(eocd + 10, true);
    const cdSize = tail.getUint32(eocd + 12, true);
    const cdStart = tail.getUint32(eocd + 16, true);
    if (count === 0xFFFF || cdStart === LIMIT || cdSize === LIMIT) throw new Error('Este .zip es de más de 4 GB (ZIP64) y la app no lo puede leer.');
    if (cdStart + cdSize > file.size) throw bad();
    const cd = new DataView(await file.slice(cdStart, cdStart + cdSize).arrayBuffer());
    const utf8 = new TextDecoder('utf-8');
    const out = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) throw bad();
      const flags = cd.getUint16(p + 8, true);
      const method = cd.getUint16(p + 10, true);
      const csize = cd.getUint32(p + 20, true);
      const usize = cd.getUint32(p + 24, true);
      const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
      const off = cd.getUint32(p + 42, true);
      const name = utf8.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl)).replace(/\\/g, '/');
      p += 46 + nl + xl + cl;
      if (name.endsWith('/')) continue;     // carpeta
      const entry = { name: name, size: usize, method: method, csize: csize, off: off, encrypted: !!(flags & 1) };
      entry.blob = function () { return entryBlob(file, entry); };
      out.push(entry);
    }
    return out;
  }

  async function entryBlob(file, e) {
    if (e.encrypted) throw new Error('«' + e.name + '» está cifrado con contraseña.');
    const h = new DataView(await file.slice(e.off, e.off + 30).arrayBuffer());
    if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('El .zip está dañado («' + e.name + '»).');
    const start = e.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const raw = file.slice(start, start + e.csize);
    if (e.method === 0) return raw;
    if (e.method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede descomprimir el .zip. Descomprímelo y vuelve a crearlo sin compresión, o usa otro navegador.');
      return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    }
    throw new Error('«' + e.name + '» usa una compresión que la app no conoce.');
  }

  return { build, read, crc32 };
})();
