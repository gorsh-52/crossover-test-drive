// Плавность трассы (баги 18.12: «у трассы резкие рубленые изгибы»; машина прыгает и бьётся на стыках покрытий у посёлков).
// Причина была одна: линейный clamp в рампах посёлков ломал и поворот дороги, и профиль земли.
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['generateTrack', 'cx', 'ground', 'TRACK', 'TRACK_LEN', 'FORDS', 'FORD_BANK', 'waterDepth']);
test('60 трасс: поворот дороги без изломов, радиус не меньше 20 м', () => {
  for (let seed = 1; seed <= 60; seed++) { G.generateTrack(seed); const h = 0.5;
    for (let s = 2; s < G.TRACK_LEN - 2; s += h) { const k = Math.abs((G.cx(s + h) - 2 * G.cx(s) + G.cx(s - h)) / (h * h)); assert.ok(k < 1 / 20, `трасса ${seed}, ${s} м: радиус ${(1 / k).toFixed(0)} м`); } }
});
test('60 трасс: профиль земли без изломов (кроме трамплинов), машину не подбрасывает на ровном месте', () => {
  for (let seed = 1; seed <= 60; seed++) { G.generateTrack(seed);
    for (let s = 1; s < G.TRACK_LEN - 1; s += 0.1) { if (G.TRACK.jumps.some(j => s > j.at - 1 && s < j.at + j.len + 1)) continue;
      const k = Math.abs((G.ground(s + 0.1) - 2 * G.ground(s) + G.ground(s - 0.1)) / 0.01); assert.ok(k < 0.05, `трасса ${seed}, ${s.toFixed(1)} м: кривизна профиля ${k.toFixed(3)} 1/м`); } }
});
test('60 трасс: на 100 км/ч машину нигде не выбрасывает (кроме трамплинов) — на гребнях холмов и берегов бродов v²·кривизна меньше 0,8g', () => {
  const v = 100 / 3.6;
  for (let seed = 1; seed <= 60; seed++) { G.generateTrack(seed);
    for (const f of [{ from: 1, to: G.TRACK_LEN - 1 }]) for (let s = f.from; s < f.to; s += 0.2) { if (G.TRACK.jumps.some(j => s > j.at - 2 && s < j.at + j.len + 2)) continue;
      const k = (G.ground(s + 0.1) - 2 * G.ground(s) + G.ground(s - 0.1)) / 0.01; assert.ok(-k * v * v < 0.8 * 9.81, `трасса ${seed}, ${s.toFixed(1)} м: ${(-k * v * v / 9.81).toFixed(2)}g`); } }
});
test('60 трасс: в каждом броде есть вода глубже 25 см (баг: брод на склоне оставался сухим)', () => {
  for (let seed = 1; seed <= 60; seed++) { G.generateTrack(seed); for (const f of G.FORDS) { const d = G.waterDepth((f.from + f.to) / 2); assert.ok(d > 0.25, `трасса ${seed}, брод ${f.from.toFixed(0)}: глубина ${d.toFixed(2)} м`); } }
});
