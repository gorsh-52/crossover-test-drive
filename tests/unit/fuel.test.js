// Бензин в грязи (решение 18.12: снизить расход в грязи): 630 м грязи ползком съедают меньше одной канистры (+30%). Бензин в игре — проценты 0–100
const test = require('node:test'), assert = require('node:assert');
const { loadGame } = require('./_game.js');
const G = loadGame(['GAME', 'car', 'LAT', 'INP', 'LAYOUT', 'resetGame', 'generateTrack', 'update', 'makeCar', 'ground', 'laneXc', 'CANS']);
function per100(seed, kinds) {
  G.generateTrack(seed); const q = G.LAYOUT.find(q => kinds.includes(q[2]) && q[1] - q[0] > 45); if (!q) return null;
  G.resetGame(); G.GAME.running = true; G.CANS.length = 0; G.car = G.makeCar(q[0] + 2, G.ground); G.car.vx = 25 / 3.6; G.car.wF = G.car.wR = G.car.vx / 0.37; G.car.gear = 1;
  for (const k of Object.keys(G.INP)) G.INP[k] = false; let t = 0;
  while (t < 1) { G.INP.gas = G.car.vx * 3.6 < 25; G.LAT.X = G.laneXc(G.car.x, 1, 1); G.LAT.psi = 0; G.update(1 / 60); t += 1 / 60; }   // разгон и переключения не считаем
  const f0 = G.GAME.fuel, x0 = G.car.x;
  while (G.car.x < Math.min(x0 + 40, q[1] - 3) && t < 30) { G.INP.gas = G.car.vx * 3.6 < 25; G.LAT.X = G.laneXc(G.car.x, 1, 1); G.LAT.psi = 0; G.update(1 / 60); t += 1 / 60; }
  return (f0 - G.GAME.fuel) / Math.max(1, G.car.x - x0) * 100;
}
test('по грязи ползком 25 км/ч — меньше 4,7% на 100 м: 630 м грязи меньше одной канистры', () => {
  let n = 0; for (let seed = 1; seed <= 30 && n < 4; seed++) { const p = per100(seed, ['deep', 'mud']); if (p === null) continue; n++; assert.ok(p < 4.7, `трасса ${seed}: ${p.toFixed(1)}% на 100 м`); }
  assert.ok(n >= 2, 'трасс с грязью мало: ' + n);
});
