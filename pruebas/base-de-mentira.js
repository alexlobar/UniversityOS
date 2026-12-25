/* University OS — sustituye a js/core/db.js en las pruebas: no abre ninguna base de
   datos, así que las pruebas nunca pueden leer ni cambiar tus datos de verdad. */
UOS.db = {
  NAME: 'pruebas', VERSION: 0,
  open: function () { return Promise.resolve(); },
  get: function () { return Promise.resolve(null); },
  getAll: function () { return Promise.resolve([]); },
  getAllKeys: function () { return Promise.resolve([]); },
  snapshot: function (stores, keysOf) {
    const out = {};
    stores.concat([keysOf]).forEach(function (n) { out[n] = []; });
    return Promise.resolve(out);
  },
  run: function () { return Promise.resolve(); },
  put: function () { return Promise.resolve(); },
  del: function () { return Promise.resolve(); },
  isOpen: function () { return false; },
  setHandlers: function () {}
};
