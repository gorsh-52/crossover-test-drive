// Загружает код игры (те же файлы и в том же порядке, что build.py) в изолированный контекст Node без браузера.
// DOM, canvas, звук и localStorage — заглушки: любое обращение к ним ничего не делает. Возвращает объект с глобальными именами игры.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const FILES = ['physics.js', 'common.js', 'ui.js', 'track_gen.js', 'top_env.js', 'top_objects.js', 'top_tilt.js', 'top.js', 'meta.js'];
function stub(name) {   // объект-«чёрная дыра»: свойства, вызовы и new возвращают такую же заглушку
  const f = function () {}; let p;
  p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === 'then' ? undefined : k === Symbol.iterator ? function* () {} : (k in t ? t[k] : p), set: () => true, apply: () => p, construct: () => p, has: () => true });
  return p;
}
function loadGame(names, seed = 12345) {
  const store = {}, ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const doc = stub(); const ctx = { console, Math: Object.create(Math), JSON, Date, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, performance: { now: () => 0 },
    document: doc, localStorage: ls, navigator: stub(), location: { search: '?gl=0', href: '' }, screen: { width: 390, height: 844 }, devicePixelRatio: 1, innerWidth: 390, innerHeight: 844,
    addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), AudioContext: undefined, Image: function () { return {}; }, fetch: () => new Promise(() => {}), ASSETS: {} };
  // случайность детерминирована: тест повторяется один в один
  let sd = seed; ctx.Math.random = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  // живые привязки: let-переменные игры (car, traffic, LAT…) читаются и пишутся через геттеры и сеттеры
  const acc = names.map(n => `get ${n}() { return ${n}; }, set ${n}(v) { ${n} = v; }`).join(', ');
  const src = FILES.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n') + `\n;globalThis.__G = { ${acc}, run: (code) => eval(code) };`;
  vm.runInContext(src, ctx, { filename: 'game.js' });
  return ctx.__G;
}
module.exports = { loadGame };
