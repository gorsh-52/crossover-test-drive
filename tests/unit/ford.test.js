// Брод (19.12, Илья: «броды бесят», «давай вообще не будем глохнуть»): вода заметно тормозит машину, мотор не глохнет ни на какой скорости.
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'INP', 'resetGame', 'generateTrack', 'update', 'makeCar', 'ground', 'laneXc', 'FORDS', 'waterDepth', 'DIFFK', 'traffic', 'ENV']);
function cross(kmh) {
  G.generateTrack(7); G.resetGame(); G.GAME.running = true; G.DIFFK.traffic = 0; G.traffic = []; Object.assign(G.ENV, { weather: 'clear', wInt: 0, wet: 0, next: 999 });
  const f = G.FORDS[0], S = f.from - 6; G.car = G.makeCar(S, G.ground); G.LAT.X = G.laneXc(S, 1, 1); G.LAT.psi = 0;
  for (const k of Object.keys(G.INP)) G.INP[k] = false; G.car.vx = kmh / 3.6; G.car.wF = G.car.wR = G.car.vx / 0.36;
  let stall = 0, vIn = 0, vMin = 1e9, inside = false;
  for (let i = 0; i < 60 * 6 && G.car.x < f.to + 2; i++) { G.INP.gas = kmh2() < kmh; G.update(1 / 60); stall = Math.max(stall, G.car.stall || 0);
    if (G.waterDepth(G.car.x) > 0.2) { if (!inside) { inside = true; vIn = G.car.vx * 3.6; } vMin = Math.min(vMin, G.car.vx * 3.6); } }
  return { stall, vIn, vMin, x: G.car.x, to: f.to };
  function kmh2() { return G.car.vx * 3.6; }
}
test('въехал в брод на 60 км/ч: не заглох, но вода сбросила скорость минимум на 15 км/ч', () => {
  const r = cross(60); assert.strictEqual(r.stall, 0, 'заглох на 60 км/ч'); assert.ok(r.vIn - r.vMin > 15, `скорость в воде ${Math.round(r.vIn)} → ${Math.round(r.vMin)} км/ч`); assert.ok(r.x >= r.to, 'не проехал брод');
});
test('влетел в брод на 120 км/ч: не заглох, вода сбросила скорость', () => {
  const r = cross(120); assert.strictEqual(r.stall, 0, 'заглох на ' + r.stall.toFixed(2) + ' с'); assert.ok(r.vIn - r.vMin > 15, `скорость в воде ${Math.round(r.vIn)} → ${Math.round(r.vMin)} км/ч`);
});
