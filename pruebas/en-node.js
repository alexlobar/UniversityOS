/* Pasa las pruebas sin navegador: node en-node.js. Lo usa Comprobar-version.ps1. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, Blob: Blob, crypto: globalThis.crypto };
ctx.window = ctx;
vm.createContext(ctx);
['js/core/utils.js', 'pruebas/base-de-mentira.js', 'js/core/store.js', 'js/core/calc.js', 'pruebas/calculos.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
});
const p = ctx.UOS.pruebas;
p.failed.forEach(function (r) { console.log('MAL  ' + r.group + ': ' + r.name + ' -> sale ' + r.got + ' y debe ser ' + r.want); });
console.log(p.results.length - p.failed.length + ' de ' + p.results.length + ' comprobaciones bien');
process.exitCode = p.failed.length ? 1 : 0;
