// Комментарий «//», вставленный посреди строки, глотает код до её конца (18.12 так пропали: свет ночью и вечером, раздвигание машин после касания, стиль разметки).
// Ищем строки, где после «//» идёт русский текст, а за ним снова код: присваивание или вызов после «;».
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), FILES = ['common.js', 'physics.js', 'ui.js', 'track_gen.js', 'top_env.js', 'top_objects.js', 'top_tilt.js', 'top.js', 'meta.js', 'gl/gl3d.js', 'gl/lowcars.js'];
test('нет кода, проглоченного комментарием «//» посреди строки', () => {
  const bad = [];
  for (const f of FILES) { const p = path.join(ROOT, f); if (!fs.existsSync(p)) continue;
    fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => { const m = /(?<![:'"`\\])\/\/(.*)$/.exec(l); if (!m) return; const tail = m[1];
      if (/[а-яё]/i.test(tail) && /;\s*[A-Za-z_$][\w$.\[\]]*\s*(=[^=]|\(|\+=|-=)/.test(tail)) bad.push(`${f}:${i + 1}: ${tail.slice(0, 80)}`); }); }
  assert.deepStrictEqual(bad, []);
});
