// Следы колёс на снегу, грунте и траве (FR-59): свои и трафика, на асфальте нет, буфер не растёт бесконечно
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'TRK', 'TRK_MAX', 'traffic', 'emitTracks', 'resetTracks', 'softAt', 'resetGame', 'setTrkMode', 'generateTrack', 'LAYOUT', 'cx', 'laneXc', 'setSeasons']);
G.generateTrack(1001);
G.setTrkMode('mix');
const find = (kinds) => G.LAYOUT.find(q => kinds.includes(q[2]) && q[1] - q[0] > 60);
function drive(s0, X0, metres, off = 0) { G.resetGame(); G.resetTracks(); G.traffic = []; G.LAT.psi = 0; for (let m = 0; m <= metres; m += 0.2) { G.car.x = s0 + m; G.LAT.X = G.cx(s0 + m) + off; G.emitTracks(false); } return G.TRK.n; }

test('на грунте и снегу машина оставляет следы четырьмя колёсами', () => {
  const q = find(['gravel', 'mud', 'packed', 'deepsnow']); assert.ok(q, 'нет мягкого участка'); const n = drive(q[0] + 5, 0, 30, 1.8);
  assert.ok(n >= 4 * 40, 'отрезков следа на 30 м: ' + n);
});
test('на асфальте следов колёс нет', () => {
  const q = find(['asphalt']); const n = drive(q[0] + 5, 0, 30, 1.85); assert.strictEqual(n, 0);
});
test('съехали на траву с асфальта — на траве следы есть', () => {
  const q = find(['asphalt']); const n = drive(q[0] + 5, 0, 30, 15); assert.ok(n > 100, 'на траве отрезков ' + n); assert.strictEqual(G.softAt(G.cx(q[0] + 10) + 15, q[0] + 10).match(/grass|snowfield/) !== null, true);
});
test('трафик на грунте оставляет две колеи', () => {
  const q = find(['gravel', 'mud', 'packed', 'deepsnow']); G.resetGame(); G.resetTracks(); G.car.x = q[0] + 5; G.LAT.X = G.cx(G.car.x);
  const t = { s: q[0] + 20, dir: 1, lane: 0, lp: 0, len: 4.5, wid: 1.8, kind: 'sedan', xOff: 0, yawOff: 0 }; G.traffic = [t];
  for (let m = 0; m < 30; m += 0.25) { t.s = q[0] + 20 + m; G.emitTracks(true); }
  assert.ok(G.TRK.n >= 2 * 25, 'отрезков от трафика: ' + G.TRK.n);
});
test('буфер следов ограничен: старые затираются новыми', () => {
  const q = find(['gravel', 'mud', 'packed', 'deepsnow']); G.resetGame(); G.resetTracks(); G.traffic = [];
  for (let k = 0; k < 3000; k++) { G.car.x = q[0] + 5 + (k % 50) * 0.7; G.LAT.X = G.cx(G.car.x) + 1.8; if (k % 50 === 0) G.TRK.last.clear(); G.emitTracks(false); }
  assert.ok(G.TRK.n > G.TRK_MAX, 'не дошли до переполнения: ' + G.TRK.n); assert.strictEqual(G.TRK.X1.length, G.TRK_MAX);
});
test('вариант «только колея» не пишет следов машин (самый лёгкий), переключение по кругу', () => {
  const q = find(['gravel', 'mud', 'packed', 'deepsnow']); G.setTrkMode('cheap'); assert.strictEqual(drive(q[0] + 5, 0, 30, 1.8), 0);
  G.setTrkMode(); assert.ok(drive(q[0] + 5, 0, 30, 1.8) > 100, 'после cheap идёт cars, следы есть'); G.setTrkMode('mix');
});
