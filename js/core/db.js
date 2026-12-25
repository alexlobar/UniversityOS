/* University OS — acceso a IndexedDB.
   Solo abre la base, aplica migraciones y ejecuta transacciones.
   No sanea datos (eso es cosa de store) ni toca el DOM. */
UOS.db = (function () {
  'use strict';

  /* El nombre es propio de esta app: IndexedDB, como localStorage, es del
     dominio entero (alexlobar.github.io) y lo comparten todas las apps. */
  const NAME = 'universityOS';
  const VERSION = 4;

  /* Una función por versión del esquema. Se ejecutan en orden desde la que
     tenga el navegador hasta VERSION. Nunca se edita una ya publicada:
     los cambios van en una nueva (v2, v3…). */
  const MIGRATIONS = {
    1: function (db) {
      db.createObjectStore('subjects', { keyPath: 'id' });
      ['units', 'documents', 'notes', 'assessments'].forEach(function (name) {
        db.createObjectStore(name, { keyPath: 'id' }).createIndex('subjectId', 'subjectId');
      });
      db.createObjectStore('files', { keyPath: 'id' });   // { id, blob }
      db.createObjectStore('meta', { keyPath: 'key' });   // { key, value }
    },
    // v1.1.0: sesiones de estudio y eventos propios del calendario. El
    // cronómetro va en meta (clave 'timer'), que ya existe.
    2: function (db) {
      db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('subjectId', 'subjectId');
      db.createObjectStore('events', { keyPath: 'id' });   // subjectId puede ser null: sin índice
    },
    // v1.3.0: expediente (asignaturas aprobadas). subjectId solo si vino de una asignatura de la app.
    3: function (db) {
      db.createObjectStore('records', { keyPath: 'id' });
    },
    // v1.6.0: texto sacado de los documentos (Word, PowerPoint…) para buscar dentro.
    // Clave = fileId. Es una caché: se rehace desde el archivo y no va en las copias.
    4: function (db) {
      db.createObjectStore('texts', { keyPath: 'id' });
    }
  };

  let db = null;
  let onVersionChange = null;
  let onBlocked = null;

  function open() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('Este navegador no permite guardar datos (IndexedDB no disponible).')); return; }
      let req;
      try { req = indexedDB.open(NAME, VERSION); } catch (err) { reject(err); return; }

      req.onupgradeneeded = function (ev) {
        const d = req.result;
        for (let v = ev.oldVersion + 1; v <= VERSION; v++) {
          if (MIGRATIONS[v]) MIGRATIONS[v](d, req.transaction);
        }
      };
      req.onsuccess = function () {
        db = req.result;
        // Otra pestaña abre una versión nueva de la app: cerramos para no bloquearla.
        db.onversionchange = function () {
          db.close();
          db = null;
          if (onVersionChange) onVersionChange();
        };
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error('No se pudo abrir la base de datos.')); };
      // Otra pestaña con la versión vieja sigue abierta: avisamos, la apertura sigue esperando.
      req.onblocked = function () { if (onBlocked) onBlocked(); };
    });
  }

  function request(r) {
    return new Promise(function (resolve, reject) {
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
    });
  }

  function done(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('Transacción cancelada')); };
    });
  }

  function ensure() {
    if (!db) throw new Error('La base de datos no está abierta.');
    return db;
  }

  function getAll(store) {
    return request(ensure().transaction(store).objectStore(store).getAll());
  }
  function getAllKeys(store) {
    return request(ensure().transaction(store).objectStore(store).getAllKeys());
  }
  function get(store, key) {
    return request(ensure().transaction(store).objectStore(store).get(key));
  }

  /** Varias colecciones enteras y las claves de otra, leídas en el mismo instante: { nombre: lista }. */
  function snapshot(stores, keysOf) {
    const tx = ensure().transaction(stores.concat([keysOf]));
    const out = {};
    return Promise.all(stores.map(function (n) {
      return request(tx.objectStore(n).getAll()).then(function (list) { out[n] = list; });
    }).concat([request(tx.objectStore(keysOf).getAllKeys()).then(function (keys) { out[keysOf] = keys; })]))
      .then(function () { return out; });
  }

  /**
   * Transacción de escritura sobre varias colecciones a la vez.
   * fn recibe { nombre: objectStore }. Se resuelve cuando todo se ha escrito
   * (o nada, si algo falla: IndexedDB deshace la transacción entera).
   */
  function run(stores, fn) {
    try {
      const names = [].concat(stores);
      const tx = ensure().transaction(names, 'readwrite');
      const s = {};
      names.forEach(function (n) { s[n] = tx.objectStore(n); });
      fn(s);
      return done(tx);
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function put(store, value) { return run(store, function (s) { s[store].put(value); }); }
  function del(store, key) { return run(store, function (s) { s[store].delete(key); }); }

  return {
    NAME, VERSION,
    open, get, getAll, getAllKeys, snapshot, run, put, del,
    isOpen: function () { return !!db; },
    setHandlers: function (h) { onVersionChange = h.versionChange || null; onBlocked = h.blocked || null; }
  };
})();
